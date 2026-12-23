from __future__ import annotations

import ipaddress
import math
import re
from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

ComponentType = Literal[
    "physical_machine",
    "virtual_machine",
    "application_server",
    "web_server",
    "database_server",
    "load_balancer",
    "firewall",
    "router",
    "switch",
    "reverse_proxy",
    "cache_server",
    "monitoring_server",
    "external_service",
    "custom",
]

EnvironmentType = Literal[
    "production",
    "preproduction",
    "staging",
    "uat",
    "development",
    "testing",
    "dr",
    "other",
    "unspecified",
]

ComponentStatus = Literal["active", "archived"]
IPAddressType = Literal["ipv4", "ipv6"]
ComponentSortBy = Literal["name", "component_type", "environment", "created_at", "updated_at"]
SortOrder = Literal["asc", "desc"]

HOSTNAME_PATTERN = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,253}[A-Za-z0-9])?$")


def _ensure_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _strip_optional(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned if cleaned else None


def parse_and_normalize_ip(raw_address: str) -> tuple[str, IPAddressType]:
    cleaned = raw_address.strip()
    try:
        parsed = ipaddress.ip_address(cleaned)
    except ValueError as exc:
        raise ValueError(f"'{raw_address}' is not a valid IPv4 or IPv6 address.") from exc
    addr_type: IPAddressType = "ipv4" if parsed.version == 4 else "ipv6"
    return parsed.compressed, addr_type


class IPAddressCreateInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    address: str = Field(min_length=2, max_length=45)
    label: str | None = Field(default=None, max_length=100)
    is_primary: bool = False
    environment_assignment_id: str | None = Field(default=None, max_length=64)

    @field_validator("address")
    @classmethod
    def validate_ip(cls, value: str) -> str:
        normalized, _ = parse_and_normalize_ip(value)
        return normalized

    @field_validator("label")
    @classmethod
    def clean_label(cls, value: str | None) -> str | None:
        return _strip_optional(value)


class IPAddressUpdateInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    address: str | None = Field(default=None, min_length=2, max_length=45)
    label: str | None = Field(default=None, max_length=100)
    is_primary: bool | None = None

    @field_validator("address")
    @classmethod
    def validate_ip(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized, _ = parse_and_normalize_ip(value)
        return normalized

    @field_validator("label")
    @classmethod
    def clean_label(cls, value: str | None) -> str | None:
        return _strip_optional(value)


class ComponentCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=200)
    component_type: ComponentType
    custom_type_label: str | None = Field(default=None, max_length=100)
    hostname: str | None = Field(default=None, max_length=255)
    description: str | None = Field(default=None, max_length=4000)
    purpose: str | None = Field(default=None, max_length=500)
    environment: EnvironmentType = "unspecified"
    custom_environment_label: str | None = Field(default=None, max_length=100)
    zone_id: str | None = Field(default=None, max_length=64)
    operating_system: str | None = Field(default=None, max_length=200)
    cpu_cores: int | None = Field(default=None, ge=1, le=4096)
    memory_gb: float | None = Field(default=None, gt=0.0, le=1_048_576.0)
    storage_gb: float | None = Field(default=None, gt=0.0, le=100_000_000.0)
    additional_specs: str | None = Field(default=None, max_length=4000)
    owner: str | None = Field(default=None, max_length=200)
    ip_addresses: list[IPAddressCreateInput] = Field(default_factory=list, max_length=64)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Component name cannot be empty.")
        return cleaned

    @field_validator(
        "custom_type_label",
        "description",
        "purpose",
        "custom_environment_label",
        "operating_system",
        "additional_specs",
        "owner",
    )
    @classmethod
    def clean_optional_strings(cls, value: str | None) -> str | None:
        return _strip_optional(value)

    @field_validator("hostname")
    @classmethod
    def validate_hostname(cls, value: str | None) -> str | None:
        cleaned = _strip_optional(value)
        if cleaned is None:
            return None
        if not HOSTNAME_PATTERN.match(cleaned):
            raise ValueError(
                "Hostname may only contain letters, digits, dots, hyphens, and underscores."
            )
        return cleaned

    @field_validator("memory_gb", "storage_gb")
    @classmethod
    def validate_finite_capacity(cls, value: float | None) -> float | None:
        if value is not None and not math.isfinite(value):
            raise ValueError("Specification value must be a finite number.")
        return value

    @model_validator(mode="after")
    def validate_ip_rules(self) -> ComponentCreateRequest:
        primary_count = sum(1 for ip in self.ip_addresses if ip.is_primary)
        if primary_count > 1:
            raise ValueError("At most one IP address can be marked as primary.")

        seen: set[str] = set()
        for ip in self.ip_addresses:
            if ip.address in seen:
                raise ValueError(f"Duplicate IP address '{ip.address}' for the same component.")
            seen.add(ip.address)

        if self.ip_addresses and primary_count == 0:
            self.ip_addresses[0].is_primary = True
        return self


class ComponentUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=200)
    component_type: ComponentType | None = None
    custom_type_label: str | None = Field(default=None, max_length=100)
    hostname: str | None = Field(default=None, max_length=255)
    description: str | None = Field(default=None, max_length=4000)
    purpose: str | None = Field(default=None, max_length=500)
    environment: EnvironmentType | None = None
    custom_environment_label: str | None = Field(default=None, max_length=100)
    zone_id: str | None = Field(default=None, max_length=64)
    operating_system: str | None = Field(default=None, max_length=200)
    cpu_cores: int | None = Field(default=None, ge=1, le=4096)
    memory_gb: float | None = Field(default=None, gt=0.0, le=1_048_576.0)
    storage_gb: float | None = Field(default=None, gt=0.0, le=100_000_000.0)
    additional_specs: str | None = Field(default=None, max_length=4000)
    owner: str | None = Field(default=None, max_length=200)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Component name cannot be empty.")
        return cleaned

    @field_validator(
        "custom_type_label",
        "description",
        "purpose",
        "custom_environment_label",
        "operating_system",
        "additional_specs",
        "owner",
    )
    @classmethod
    def clean_optional_strings(cls, value: str | None) -> str | None:
        return _strip_optional(value)

    @field_validator("hostname")
    @classmethod
    def validate_hostname(cls, value: str | None) -> str | None:
        cleaned = _strip_optional(value)
        if cleaned is None:
            return None
        if not HOSTNAME_PATTERN.match(cleaned):
            raise ValueError(
                "Hostname may only contain letters, digits, dots, hyphens, and underscores."
            )
        return cleaned

    @field_validator("memory_gb", "storage_gb")
    @classmethod
    def validate_finite_capacity(cls, value: float | None) -> float | None:
        if value is not None and not math.isfinite(value):
            raise ValueError("Specification value must be a finite number.")
        return value


class IPAddressResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    component_id: str
    environment_assignment_id: str | None = None
    address: str
    address_type: IPAddressType
    label: str | None
    is_primary: bool
    created_at: datetime
    updated_at: datetime

    @field_validator("created_at", "updated_at", mode="after")
    @classmethod
    def normalize_utc(cls, v: datetime) -> datetime:
        return _ensure_utc(v)


class LinkedDiagramRef(BaseModel):
    diagram_id: str
    diagram_name: str
    node_id: str


class ComponentLinkSummary(BaseModel):
    """Live component summary attached to linked DiagramNode responses."""

    id: str
    name: str
    component_type: ComponentType
    custom_type_label: str | None
    hostname: str | None
    environment: EnvironmentType
    custom_environment_label: str | None
    zone_id: str | None = None
    zone_name: str | None = None
    operating_system: str | None
    owner: str | None
    status: ComponentStatus
    primary_ip: str | None
    ip_addresses: list[IPAddressResponse]
    assigned_environments: list[EnvironmentType] = Field(default_factory=list)
    hosted_on_name: str | None = None
    shared_infrastructure: bool = False


class ComponentSummaryResponse(BaseModel):
    id: str
    name: str
    component_type: ComponentType
    custom_type_label: str | None
    hostname: str | None
    environment: EnvironmentType
    custom_environment_label: str | None
    zone_id: str | None = None
    zone_name: str | None = None
    owner: str | None
    status: ComponentStatus
    primary_ip: str | None
    ip_count: int
    diagram_count: int
    assigned_environments: list[EnvironmentType] = Field(default_factory=list)
    hosted_on_name: str | None = None
    shared_infrastructure: bool = False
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


class ComponentDetailResponse(BaseModel):
    id: str
    name: str
    component_type: ComponentType
    custom_type_label: str | None
    hostname: str | None
    description: str | None
    purpose: str | None
    environment: EnvironmentType
    custom_environment_label: str | None
    zone_id: str | None = None
    zone_name: str | None = None
    operating_system: str | None
    cpu_cores: int | None
    memory_gb: float | None
    storage_gb: float | None
    additional_specs: str | None
    owner: str | None
    status: ComponentStatus
    ip_addresses: list[IPAddressResponse]
    diagrams: list[LinkedDiagramRef]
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


class PaginatedComponentsResponse(BaseModel):
    items: list[ComponentSummaryResponse]
    total: int
    page: int
    page_size: int
    total_pages: int


class SmartAddItemInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=200)
    hostname: str | None = Field(default=None, max_length=255)
    ip_address: str | None = Field(default=None, max_length=45)
    ip_label: str | None = Field(default=None, max_length=100)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Component name cannot be empty.")
        return cleaned

    @field_validator("hostname")
    @classmethod
    def validate_hostname(cls, value: str | None) -> str | None:
        cleaned = _strip_optional(value)
        if cleaned is None:
            return None
        if not HOSTNAME_PATTERN.match(cleaned):
            raise ValueError(
                "Hostname must contain only letters, digits, dots, hyphens, or underscores."
            )
        return cleaned

    @field_validator("ip_address")
    @classmethod
    def validate_ip(cls, value: str | None) -> str | None:
        cleaned = _strip_optional(value)
        if cleaned is None:
            return None
        normalized, _ = parse_and_normalize_ip(cleaned)
        return normalized

    @field_validator("ip_label")
    @classmethod
    def clean_ip_label(cls, value: str | None) -> str | None:
        return _strip_optional(value)


class SmartAddComponentsRequest(BaseModel):
    """Create multiple similar servers/components in one atomic transaction."""

    model_config = ConfigDict(extra="forbid")

    component_type: ComponentType = "application_server"
    custom_type_label: str | None = Field(default=None, max_length=100)
    environment: EnvironmentType = "unspecified"
    custom_environment_label: str | None = Field(default=None, max_length=100)
    zone_id: str | None = Field(default=None, max_length=64)
    purpose: str | None = Field(default=None, max_length=500)
    description: str | None = Field(default=None, max_length=2000)
    operating_system: str | None = Field(default=None, max_length=200)
    cpu_cores: int | None = Field(default=None, ge=1, le=4096)
    memory_gb: float | None = Field(default=None, gt=0, le=1048576)
    storage_gb: float | None = Field(default=None, gt=0, le=10485760)
    additional_specs: str | None = Field(default=None, max_length=2000)
    owner: str | None = Field(default=None, max_length=200)
    items: list[SmartAddItemInput] = Field(min_length=1, max_length=100)

    @field_validator(
        "custom_type_label",
        "custom_environment_label",
        "zone_id",
        "purpose",
        "description",
        "operating_system",
        "additional_specs",
        "owner",
    )
    @classmethod
    def strip_text(cls, value: str | None) -> str | None:
        return _strip_optional(value)


class SmartAddComponentsResponse(BaseModel):
    created_count: int
    items: list[ComponentSummaryResponse]


class IPConflictCheckRequest(BaseModel):
    """Soft-warning check for IP addresses already used by active components in an environment."""

    model_config = ConfigDict(extra="forbid")

    environment: EnvironmentType = "unspecified"
    addresses: list[str] = Field(default_factory=list, max_length=100)
    exclude_component_id: str | None = Field(default=None, max_length=64)


class IPConflictItem(BaseModel):
    address: str
    component_id: str
    component_name: str
    component_type: ComponentType


class IPConflictCheckResponse(BaseModel):
    conflicts: list[IPConflictItem]
