from __future__ import annotations

from datetime import datetime, timezone
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base

if TYPE_CHECKING:
    from app.models.component import InfrastructureComponent
    from app.models.diagram import DiagramEdge
    from app.models.hosting import ComponentEnvironmentAssignment


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Connection(Base):
    """Documented directional network relationship between two InfrastructureComponents."""

    __tablename__ = "connections"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str | None] = mapped_column(String(200), nullable=True, index=True)
    environment: Mapped[str] = mapped_column(
        String(50), nullable=False, default="unspecified", index=True
    )
    source_component_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("infrastructure_components.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    destination_component_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("infrastructure_components.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    source_assignment_id: Mapped[str | None] = mapped_column(
        String(64),
        ForeignKey("component_environment_assignments.id", ondelete="RESTRICT"),
        nullable=True,
        index=True,
    )
    destination_assignment_id: Mapped[str | None] = mapped_column(
        String(64),
        ForeignKey("component_environment_assignments.id", ondelete="RESTRICT"),
        nullable=True,
        index=True,
    )
    purpose: Mapped[str | None] = mapped_column(String(500), nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="active", index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    source_component: Mapped[InfrastructureComponent] = relationship(
        "InfrastructureComponent",
        foreign_keys=[source_component_id],
    )
    destination_component: Mapped[InfrastructureComponent] = relationship(
        "InfrastructureComponent",
        foreign_keys=[destination_component_id],
    )
    source_assignment: Mapped[ComponentEnvironmentAssignment | None] = relationship(
        "ComponentEnvironmentAssignment",
        foreign_keys=[source_assignment_id],
    )
    destination_assignment: Mapped[ComponentEnvironmentAssignment | None] = relationship(
        "ComponentEnvironmentAssignment",
        foreign_keys=[destination_assignment_id],
    )
    ports: Mapped[list[ConnectionPort]] = relationship(
        "ConnectionPort",
        back_populates="connection",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="ConnectionPort.created_at",
    )
    diagram_edges: Mapped[list[DiagramEdge]] = relationship(
        "DiagramEdge",
        back_populates="connection",
        passive_deletes=True,
    )


class ConnectionPort(Base):
    """Protocol and port specification belonging to a parent Connection (1:N)."""

    __tablename__ = "connection_ports"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    connection_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("connections.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    protocol: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    port: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    description: Mapped[str | None] = mapped_column(String(300), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    connection: Mapped[Connection] = relationship("Connection", back_populates="ports")
