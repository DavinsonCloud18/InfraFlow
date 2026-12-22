from __future__ import annotations

from datetime import datetime, timezone
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base

if TYPE_CHECKING:
    from app.models.component import InfrastructureComponent


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class DiscoverySession(Base):
    """Auditable on-demand infrastructure discovery session stored separately from inventory."""

    __tablename__ = "discovery_sessions"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    target_scope: Mapped[str] = mapped_column(Text, nullable=False)
    resolved_targets_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    target_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    discovery_methods_json: Mapped[str] = mapped_column(Text, nullable=False, default='["icmp"]')
    selected_ports_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    execution_origin: Mapped[str] = mapped_column(
        String(200), nullable=False, default="InfraFlow Host"
    )
    authorization_confirmed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    authorization_confirmed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="draft", index=True)
    completed_targets: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    error_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, index=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    hosts: Mapped[list[DiscoveryHost]] = relationship(
        "DiscoveryHost",
        back_populates="session",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class DiscoveryHost(Base):
    """Single target observation produced during a DiscoverySession (never auto-imported)."""

    __tablename__ = "discovery_hosts"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    session_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("discovery_sessions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    ip_address: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    address_type: Mapped[str] = mapped_column(String(16), nullable=False)
    hostname: Mapped[str | None] = mapped_column(String(255), nullable=True)
    host_availability: Mapped[str] = mapped_column(
        String(24), nullable=False, default="not_tested", index=True
    )
    inventory_match_id: Mapped[str | None] = mapped_column(
        String(64),
        ForeignKey("infrastructure_components.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    match_status: Mapped[str] = mapped_column(
        String(24), nullable=False, default="no_match", index=True
    )
    import_status: Mapped[str] = mapped_column(
        String(24), nullable=False, default="not_imported", index=True
    )
    discovered_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    session: Mapped[DiscoverySession] = relationship("DiscoverySession", back_populates="hosts")
    inventory_match: Mapped[InfrastructureComponent | None] = relationship(
        "InfrastructureComponent",
        foreign_keys=[inventory_match_id],
    )
    port_results: Mapped[list[DiscoveryPortResult]] = relationship(
        "DiscoveryPortResult",
        back_populates="discovery_host",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    import_records: Mapped[list[DiscoveryImportRecord]] = relationship(
        "DiscoveryImportRecord",
        back_populates="discovery_host",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class DiscoveryPortResult(Base):
    """Immutable TCP port observation for a discovered host."""

    __tablename__ = "discovery_port_results"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    discovery_host_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("discovery_hosts.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    port: Mapped[int] = mapped_column(Integer, nullable=False)
    protocol: Mapped[str] = mapped_column(String(16), nullable=False, default="tcp")
    result: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    response_time_ms: Mapped[float | None] = mapped_column(Float, nullable=True)
    error_code: Mapped[str | None] = mapped_column(String(64), nullable=True)
    tested_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    discovery_host: Mapped[DiscoveryHost] = relationship(
        "DiscoveryHost", back_populates="port_results"
    )


class DiscoveryImportRecord(Base):
    """Audit trail linking an approved DiscoveryHost to the resulting InfrastructureComponent."""

    __tablename__ = "discovery_import_records"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    discovery_host_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("discovery_hosts.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    component_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("infrastructure_components.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    import_action: Mapped[str] = mapped_column(String(24), nullable=False)
    imported_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    discovery_host: Mapped[DiscoveryHost] = relationship(
        "DiscoveryHost", back_populates="import_records"
    )
    component: Mapped[InfrastructureComponent] = relationship(
        "InfrastructureComponent",
        foreign_keys=[component_id],
    )
