from __future__ import annotations

from datetime import datetime, timezone
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, ForeignKey, Index, String, Text, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base

if TYPE_CHECKING:
    from app.models.component import ComponentIPAddress, InfrastructureComponent
    from app.models.zone import Zone


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class ComponentEnvironmentAssignment(Base):
    """Associates an InfrastructureComponent with a specific environment and env-scoped properties."""

    __tablename__ = "component_environment_assignments"
    __table_args__ = (
        Index(
            "uq_active_component_env_assignment",
            "component_id",
            "environment",
            unique=True,
            sqlite_where=text("status = 'active'"),
        ),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    component_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("infrastructure_components.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    environment: Mapped[str] = mapped_column(
        String(50), nullable=False, default="unspecified", index=True
    )
    custom_environment_label: Mapped[str | None] = mapped_column(String(100), nullable=True)
    zone_id: Mapped[str | None] = mapped_column(
        String(64),
        ForeignKey("zones.id", ondelete="RESTRICT"),
        nullable=True,
        index=True,
    )
    owner: Mapped[str | None] = mapped_column(String(200), nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="active", index=True)
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    component: Mapped[InfrastructureComponent] = relationship(
        "InfrastructureComponent",
        back_populates="environment_assignments",
    )
    zone: Mapped[Zone | None] = relationship("Zone")
    ip_addresses: Mapped[list[ComponentIPAddress]] = relationship(
        "ComponentIPAddress",
        back_populates="environment_assignment",
    )


class HostingRelationship(Base):
    """Explicit Host -> Hosted Component relationship (distinct from network Connections)."""

    __tablename__ = "hosting_relationships"
    __table_args__ = (
        Index(
            "uq_active_primary_host",
            "hosted_component_id",
            unique=True,
            sqlite_where=text("status = 'active'"),
        ),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    host_component_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("infrastructure_components.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    hosted_component_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("infrastructure_components.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    # physical | virtual | logical | other
    relationship_type: Mapped[str] = mapped_column(
        String(32), nullable=False, default="virtual", index=True
    )
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="active", index=True)
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    host_component: Mapped[InfrastructureComponent] = relationship(
        "InfrastructureComponent",
        foreign_keys=[host_component_id],
        back_populates="hosting_relationships",
    )
    hosted_component: Mapped[InfrastructureComponent] = relationship(
        "InfrastructureComponent",
        foreign_keys=[hosted_component_id],
        back_populates="hosted_by_relationships",
    )
