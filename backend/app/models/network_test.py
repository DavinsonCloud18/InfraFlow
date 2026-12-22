from __future__ import annotations

from datetime import datetime, timezone
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base

if TYPE_CHECKING:
    from app.models.component import InfrastructureComponent
    from app.models.connection import Connection, ConnectionPort


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class NetworkTest(Base):
    """Immutable historical record of a single Local or PAM connectivity test observation."""

    __tablename__ = "network_tests"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    test_type: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    execution_method: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    execution_origin: Mapped[str] = mapped_column(String(200), nullable=False, index=True)

    execution_component_id: Mapped[str | None] = mapped_column(
        String(64),
        ForeignKey("infrastructure_components.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    target_component_id: Mapped[str | None] = mapped_column(
        String(64),
        ForeignKey("infrastructure_components.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    connection_id: Mapped[str | None] = mapped_column(
        String(64),
        ForeignKey("connections.id", ondelete="RESTRICT"),
        nullable=True,
        index=True,
    )
    connection_port_id: Mapped[str | None] = mapped_column(
        String(64),
        ForeignKey("connection_ports.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    # Computed server-side for connection-scoped tests: direct | indirect | unknown (None for standalone)
    applicability: Mapped[str | None] = mapped_column(String(16), nullable=True, index=True)

    source_ip_snapshot: Mapped[str | None] = mapped_column(String(64), nullable=True)
    destination_ip: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    protocol: Mapped[str] = mapped_column(String(16), nullable=False)
    destination_port: Mapped[int | None] = mapped_column(Integer, nullable=True)

    result: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    response_time_ms: Mapped[float | None] = mapped_column(Float, nullable=True)
    packet_loss_percent: Mapped[float | None] = mapped_column(Float, nullable=True)
    attempts: Mapped[int | None] = mapped_column(Integer, nullable=True)
    error_code: Mapped[str | None] = mapped_column(String(64), nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    tested_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    execution_component: Mapped[InfrastructureComponent | None] = relationship(
        "InfrastructureComponent",
        foreign_keys=[execution_component_id],
    )
    target_component: Mapped[InfrastructureComponent | None] = relationship(
        "InfrastructureComponent",
        foreign_keys=[target_component_id],
    )
    connection: Mapped[Connection | None] = relationship(
        "Connection",
        foreign_keys=[connection_id],
    )
    connection_port: Mapped[ConnectionPort | None] = relationship(
        "ConnectionPort",
        foreign_keys=[connection_port_id],
    )
