from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.component import ComponentStatus, ComponentType, EnvironmentType, IPAddressResponse

HostingRelationshipType = Literal["physical", "virtual", "logical", "other"]


def _ensure_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _strip_optional(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned if cleaned else None


class ComponentEnvironmentAssignmentCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    environment: EnvironmentType
    custom_environment_label: str | None = Field(default=None, max_length=100)
    zone_id: str | None = Field(default=None, max_length=64)
    owner: str | None = Field(default=None, max_length=200)
    description: str | None = Field(default=None, max_length=2000)

    @field_validator("custom_environment_label", "zone_id", "owner", "description")
    @classmethod
    def clean_opt(cls, value: str | None) -> str | None:
        return _strip_optional(value)


class ComponentEnvironmentAssignmentUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    custom_environment_label: str | None = Field(default=None, max_length=100)
    zone_id: str | None = Field(default=None, max_length=64)
    owner: str | None = Field(default=None, max_length=200)
    description: str | None = Field(default=None, max_length=2000)

    @field_validator("custom_environment_label", "zone_id", "owner", "description")
    @classmethod
    def clean_opt(cls, value: str | None) -> str | None:
        return _strip_optional(value)


class ComponentEnvironmentAssignmentResponse(BaseModel):
    id: str
    component_id: str
    environment: EnvironmentType
    custom_environment_label: str | None
    zone_id: str | None
    zone_name: str | None = None
    owner: str | None
    description: str | None
    status: ComponentStatus
    ip_addresses: list[IPAddressResponse] = Field(default_factory=list)
    archived_at: datetime | None
    created_at: datetime
    updated_at: datetime

    @field_validator("created_at", "updated_at", mode="after")
    @classmethod
    def norm_ts(cls, v: datetime) -> datetime:
        return _ensure_utc(v)

    @field_validator("archived_at", mode="after")
    @classmethod
    def norm_arch(cls, v: datetime | None) -> datetime | None:
        return _ensure_utc(v) if v is not None else None


class HostingRelationshipCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    host_component_id: str = Field(min_length=1, max_length=64)
    hosted_component_id: str = Field(min_length=1, max_length=64)
    relationship_type: HostingRelationshipType = "virtual"
    description: str | None = Field(default=None, max_length=2000)

    @field_validator("description")
    @classmethod
    def clean_desc(cls, value: str | None) -> str | None:
        return _strip_optional(value)


class HostingRelationshipUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    host_component_id: str | None = Field(default=None, min_length=1, max_length=64)
    relationship_type: HostingRelationshipType | None = None
    description: str | None = Field(default=None, max_length=2000)

    @field_validator("description")
    @classmethod
    def clean_desc(cls, value: str | None) -> str | None:
        return _strip_optional(value)


class HostingComponentBrief(BaseModel):
    id: str
    name: str
    component_type: ComponentType
    status: ComponentStatus


class HostingRelationshipResponse(BaseModel):
    id: str
    host_component_id: str
    host_component: HostingComponentBrief
    hosted_component_id: str
    hosted_component: HostingComponentBrief
    relationship_type: HostingRelationshipType
    description: str | None
    status: ComponentStatus
    archived_at: datetime | None
    created_at: datetime
    updated_at: datetime

    @field_validator("created_at", "updated_at", mode="after")
    @classmethod
    def norm_ts(cls, v: datetime) -> datetime:
        return _ensure_utc(v)

    @field_validator("archived_at", mode="after")
    @classmethod
    def norm_arch(cls, v: datetime | None) -> datetime | None:
        return _ensure_utc(v) if v is not None else None


class HostingHierarchyAncestor(BaseModel):
    relationship_id: str
    component_id: str
    name: str
    component_type: ComponentType
    relationship_type: HostingRelationshipType
    depth: int


class DirectHostedItem(BaseModel):
    relationship_id: str
    component_id: str
    name: str
    component_type: ComponentType
    relationship_type: HostingRelationshipType
    status: ComponentStatus


class ComponentHostingSummaryResponse(BaseModel):
    component_id: str
    hosted_on: HostingHierarchyAncestor | None
    ancestors: list[HostingHierarchyAncestor]
    direct_hosted_components: list[DirectHostedItem]
    total_active_hosted_count: int
    shared_infrastructure: bool
    shared_across_environments: bool
