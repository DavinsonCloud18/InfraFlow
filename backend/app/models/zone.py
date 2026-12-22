from __future__ import annotations

from datetime import datetime, timezone
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base

if TYPE_CHECKING:
    from app.models.component import InfrastructureComponent
    from app.models.diagram import DiagramZone


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Zone(Base):
    """Logical infrastructure zone (documentation and grouping construct, not a firewall rule)."""

    __tablename__ = "zones"
    __table_args__ = (
        UniqueConstraint("environment", "name", name="uq_zones_environment_name"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    zone_type: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    environment: Mapped[str] = mapped_column(
        String(50), nullable=False, default="unspecified", index=True
    )
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    color: Mapped[str | None] = mapped_column(String(20), nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="active", index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    components: Mapped[list[InfrastructureComponent]] = relationship(
        "InfrastructureComponent",
        back_populates="zone",
        passive_deletes=True,
    )
    diagram_zones: Mapped[list[DiagramZone]] = relationship(
        "DiagramZone",
        back_populates="zone",
        passive_deletes=True,
    )
