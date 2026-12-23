from __future__ import annotations

from datetime import datetime, timezone
from typing import TYPE_CHECKING, Any

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base

if TYPE_CHECKING:
    from app.models.component import InfrastructureComponent
    from app.models.connection import Connection
    from app.models.hosting import ComponentEnvironmentAssignment
    from app.models.zone import Zone


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Diagram(Base):
    """Persistent container for visual topology data."""

    __tablename__ = "diagrams"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    environment: Mapped[str] = mapped_column(
        String(50), nullable=False, default="unspecified", index=True
    )
    environment_review_required: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    viewport_x: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    viewport_y: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    viewport_zoom: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    nodes: Mapped[list[DiagramNode]] = relationship(
        "DiagramNode",
        back_populates="diagram",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    edges: Mapped[list[DiagramEdge]] = relationship(
        "DiagramEdge",
        back_populates="diagram",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    annotations: Mapped[list[DiagramAnnotation]] = relationship(
        "DiagramAnnotation",
        back_populates="diagram",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    diagram_zones: Mapped[list[DiagramZone]] = relationship(
        "DiagramZone",
        back_populates="diagram",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class DiagramZone(Base):
    """Per-diagram visual container representing an infrastructure Zone."""

    __tablename__ = "diagram_zones"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    diagram_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("diagrams.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    zone_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("zones.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    position_x: Mapped[float] = mapped_column(Float, nullable=False, default=80.0)
    position_y: Mapped[float] = mapped_column(Float, nullable=False, default=80.0)
    width: Mapped[float] = mapped_column(Float, nullable=False, default=420.0)
    height: Mapped[float] = mapped_column(Float, nullable=False, default=280.0)
    visual_settings: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    diagram: Mapped[Diagram] = relationship("Diagram", back_populates="diagram_zones")
    zone: Mapped[Zone] = relationship("Zone", back_populates="diagram_zones")


class DiagramNode(Base):
    """Visual topology node on a diagram canvas (separated from infrastructure inventory)."""

    __tablename__ = "diagram_nodes"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    diagram_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("diagrams.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    # Nullable reference to Phase 2 InfrastructureComponent (1 component -> many diagram nodes)
    component_id: Mapped[str | None] = mapped_column(
        String(64),
        ForeignKey("infrastructure_components.id", ondelete="RESTRICT"),
        nullable=True,
        index=True,
    )
    # Phase 9: explicit environment assignment context for this node
    environment_assignment_id: Mapped[str | None] = mapped_column(
        String(64),
        ForeignKey("component_environment_assignments.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    # Optional diagram-local visual grouping inside a DiagramZone (not infrastructure zone membership)
    diagram_zone_id: Mapped[str | None] = mapped_column(
        String(64),
        ForeignKey("diagram_zones.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    label: Mapped[str] = mapped_column(String(200), nullable=False)
    # Optional diagram-specific display label override (never mutates component.name)
    custom_label: Mapped[str | None] = mapped_column(String(200), nullable=True)
    visual_type: Mapped[str] = mapped_column(String(50), nullable=False)
    position_x: Mapped[float] = mapped_column(Float, nullable=False)
    position_y: Mapped[float] = mapped_column(Float, nullable=False)
    width: Mapped[float] = mapped_column(Float, nullable=False, default=180.0)
    height: Mapped[float] = mapped_column(Float, nullable=False, default=72.0)
    style_data: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    diagram: Mapped[Diagram] = relationship("Diagram", back_populates="nodes")
    component: Mapped[InfrastructureComponent | None] = relationship(
        "InfrastructureComponent",
        back_populates="diagram_nodes",
    )


class DiagramEdge(Base):
    """Visual directional edge connecting two visual nodes within the same diagram."""

    __tablename__ = "diagram_edges"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    diagram_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("diagrams.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    # Nullable reference to Phase 3 Connection (1 connection -> many diagram edges)
    connection_id: Mapped[str | None] = mapped_column(
        String(64),
        ForeignKey("connections.id", ondelete="RESTRICT"),
        nullable=True,
        index=True,
    )
    source_node_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("diagram_nodes.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    target_node_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("diagram_nodes.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    label: Mapped[str | None] = mapped_column(String(200), nullable=True)
    edge_type: Mapped[str] = mapped_column(String(50), nullable=False, default="smoothstep")
    animated: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    style_data: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    diagram: Mapped[Diagram] = relationship("Diagram", back_populates="edges")
    connection: Mapped[Connection | None] = relationship(
        "Connection", back_populates="diagram_edges"
    )


class DiagramAnnotation(Base):
    """Visual SVG drawing or text annotation placed in diagram logical coordinates."""

    __tablename__ = "diagram_annotations"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    diagram_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("diagrams.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    annotation_type: Mapped[str] = mapped_column(String(32), nullable=False)
    position_x: Mapped[float] = mapped_column(Float, nullable=False)
    position_y: Mapped[float] = mapped_column(Float, nullable=False)
    width: Mapped[float] = mapped_column(Float, nullable=False)
    height: Mapped[float] = mapped_column(Float, nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False, default="")
    style_data: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    z_index: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    diagram: Mapped[Diagram] = relationship("Diagram", back_populates="annotations")
