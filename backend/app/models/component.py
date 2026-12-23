from __future__ import annotations

from datetime import datetime, timezone
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base

if TYPE_CHECKING:
    from app.models.diagram import DiagramNode
    from app.models.hosting import ComponentEnvironmentAssignment, HostingRelationship
    from app.models.zone import Zone


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class InfrastructureComponent(Base):
    """Authoritative infrastructure asset/service record independent of visual diagrams."""

    __tablename__ = "infrastructure_components"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    component_type: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    custom_type_label: Mapped[str | None] = mapped_column(String(100), nullable=True)
    hostname: Mapped[str | None] = mapped_column(String(255), nullable=True, index=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    purpose: Mapped[str | None] = mapped_column(String(500), nullable=True)
    environment: Mapped[str] = mapped_column(
        String(50), nullable=False, default="unspecified", index=True
    )
    custom_environment_label: Mapped[str | None] = mapped_column(String(100), nullable=True)
    # Authoritative infrastructure zone assignment (independent of canvas visual grouping)
    zone_id: Mapped[str | None] = mapped_column(
        String(64),
        ForeignKey("zones.id", ondelete="RESTRICT"),
        nullable=True,
        index=True,
    )

    # Optional technical specifications (numeric capacities with explicit units)
    operating_system: Mapped[str | None] = mapped_column(String(200), nullable=True)
    cpu_cores: Mapped[int | None] = mapped_column(Integer, nullable=True)
    memory_gb: Mapped[float | None] = mapped_column(Float, nullable=True)
    storage_gb: Mapped[float | None] = mapped_column(Float, nullable=True)
    additional_specs: Mapped[str | None] = mapped_column(Text, nullable=True)
    owner: Mapped[str | None] = mapped_column(String(200), nullable=True)

    # Lifecycle: active | archived (no hard delete in normal workflow)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="active", index=True)
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    zone: Mapped[Zone | None] = relationship("Zone", back_populates="components")
    ip_addresses: Mapped[list[ComponentIPAddress]] = relationship(
        "ComponentIPAddress",
        back_populates="component",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="ComponentIPAddress.created_at",
    )
    diagram_nodes: Mapped[list[DiagramNode]] = relationship(
        "DiagramNode",
        back_populates="component",
        passive_deletes=True,
    )
    environment_assignments: Mapped[list[ComponentEnvironmentAssignment]] = relationship(
        "ComponentEnvironmentAssignment",
        back_populates="component",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="ComponentEnvironmentAssignment.created_at",
    )
    hosting_relationships: Mapped[list[HostingRelationship]] = relationship(
        "HostingRelationship",
        foreign_keys="HostingRelationship.host_component_id",
        back_populates="host_component",
    )
    hosted_by_relationships: Mapped[list[HostingRelationship]] = relationship(
        "HostingRelationship",
        foreign_keys="HostingRelationship.hosted_component_id",
        back_populates="hosted_component",
    )


class ComponentIPAddress(Base):
    """Separate IP address entity associated with an infrastructure component and optional env assignment."""

    __tablename__ = "component_ip_addresses"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    component_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("infrastructure_components.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    environment_assignment_id: Mapped[str | None] = mapped_column(
        String(64),
        ForeignKey("component_environment_assignments.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    address: Mapped[str] = mapped_column(String(45), nullable=False, index=True)
    address_type: Mapped[str] = mapped_column(String(10), nullable=False)
    label: Mapped[str | None] = mapped_column(String(100), nullable=True)
    is_primary: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    component: Mapped[InfrastructureComponent] = relationship(
        "InfrastructureComponent",
        back_populates="ip_addresses",
    )
    environment_assignment: Mapped[ComponentEnvironmentAssignment | None] = relationship(
        "ComponentEnvironmentAssignment",
        back_populates="ip_addresses",
    )
