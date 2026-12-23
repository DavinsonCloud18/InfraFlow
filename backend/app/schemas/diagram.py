from __future__ import annotations

import json
import math
import re
from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.component import ComponentCreateRequest, ComponentLinkSummary, EnvironmentType
from app.schemas.connection import ConnectionCreateRequest, ConnectionLinkSummary
from app.schemas.zone import ZoneLinkSummary

ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
COLOR_PATTERN = re.compile(r"^(#[0-9a-fA-F]{6}|transparent)$")

VisualNodeType = Literal[
    "generic_server",
    "generic_device",
    "generic_service",
    "generic_external_entity",
    "generic_custom_node",
]

EdgeType = Literal["default", "straight", "step", "smoothstep"]
StrokeStyle = Literal["solid", "dashed", "dotted"]
AnnotationType = Literal["text", "rectangle", "ellipse", "freehand"]

MAX_NODES_PER_DIAGRAM = 2000
MAX_EDGES_PER_DIAGRAM = 5000
MAX_ANNOTATIONS_PER_DIAGRAM = 2000
MAX_FREEHAND_POINTS = 2000


def _validate_identifier(value: str, field_name: str) -> str:
    if not ID_PATTERN.match(value):
        raise ValueError(
            f"{field_name} must be 1-64 characters using letters, digits, hyphens, or underscores."
        )
    return value


def _validate_finite(value: float, field_name: str) -> float:
    if not math.isfinite(value):
        raise ValueError(f"{field_name} must be a finite number.")
    return value


def _validate_color(value: str | None) -> str | None:
    if value is None:
        return None
    if not COLOR_PATTERN.match(value):
        raise ValueError("Color must be a 6-digit hex code (e.g. #2563eb) or 'transparent'.")
    return value


class ViewportState(BaseModel):
    model_config = ConfigDict(extra="forbid")

    x: float = 0.0
    y: float = 0.0
    zoom: float = Field(default=1.0, ge=0.1, le=4.0)

    @field_validator("x", "y", "zoom")
    @classmethod
    def check_finite(cls, v: float) -> float:
        return _validate_finite(v, "viewport coordinate")


class NodeStyleData(BaseModel):
    """Explicit supported visual style schema for topology nodes (Phase 1 Section 15)."""

    model_config = ConfigDict(extra="forbid")

    background_color: str | None = None
    border_color: str | None = None
    text_color: str | None = None
    border_style: StrokeStyle | None = None
    group_id: str | None = Field(default=None, max_length=64)

    @field_validator("background_color", "border_color", "text_color")
    @classmethod
    def check_color(cls, v: str | None) -> str | None:
        return _validate_color(v)


class EdgeStyleData(BaseModel):
    """Explicit supported visual style schema for directional edges."""

    model_config = ConfigDict(extra="forbid")

    stroke_color: str | None = None
    stroke_width: float | None = Field(default=None, ge=1.0, le=8.0)
    stroke_style: StrokeStyle | None = None
    curve_offset: float | None = Field(default=None, ge=-600.0, le=600.0)
    label_offset_x: float | None = Field(default=None, ge=-400.0, le=400.0)
    label_offset_y: float | None = Field(default=None, ge=-400.0, le=400.0)

    @field_validator("stroke_color")
    @classmethod
    def check_color(cls, v: str | None) -> str | None:
        return _validate_color(v)

    @field_validator("curve_offset", "label_offset_x", "label_offset_y")
    @classmethod
    def check_offset_finite(cls, v: float | None) -> float | None:
        if v is None:
            return None
        return _validate_finite(v, "edge offset")


class AnnotationStyleData(BaseModel):
    """Explicit supported visual style schema for SVG annotations."""

    model_config = ConfigDict(extra="forbid")

    fill_color: str | None = None
    stroke_color: str | None = None
    text_color: str | None = None
    stroke_width: float | None = Field(default=None, ge=1.0, le=12.0)
    font_size: int | None = Field(default=None, ge=10, le=72)
    opacity: float | None = Field(default=None, ge=0.1, le=1.0)
    group_id: str | None = Field(default=None, max_length=64)

    @field_validator("fill_color", "stroke_color", "text_color")
    @classmethod
    def check_color(cls, v: str | None) -> str | None:
        return _validate_color(v)


class DiagramCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    environment: EnvironmentType

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Diagram name cannot be empty.")
        return cleaned


class DiagramEnvironmentChangeRequest(BaseModel):
    """Explicit topology environment change (validated against all linked resources)."""

    model_config = ConfigDict(extra="forbid")

    environment: EnvironmentType


class DiagramUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Diagram name cannot be empty.")
        return cleaned


class ZoneVisualSettings(BaseModel):
    """Explicit supported visual settings for a DiagramZone container."""

    model_config = ConfigDict(extra="forbid")

    border_style: StrokeStyle | None = None
    opacity: float | None = Field(default=None, ge=0.05, le=1.0)
    collapsed: bool | None = None
    group_id: str | None = Field(default=None, max_length=64)


class DiagramZoneInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=64)
    zone_id: str = Field(min_length=1, max_length=64)
    position_x: float
    position_y: float
    width: float = Field(default=420.0, ge=160.0, le=5000.0)
    height: float = Field(default=280.0, ge=120.0, le=5000.0)
    visual_settings: ZoneVisualSettings = Field(default_factory=ZoneVisualSettings)

    @field_validator("id", "zone_id")
    @classmethod
    def check_ids(cls, v: str) -> str:
        return _validate_identifier(v, "diagram_zone identifier")

    @field_validator("position_x", "position_y", "width", "height")
    @classmethod
    def check_finite(cls, v: float) -> float:
        return _validate_finite(v, "diagram_zone geometry")


class DiagramZoneResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    diagram_id: str
    zone_id: str
    position_x: float
    position_y: float
    width: float
    height: float
    visual_settings: ZoneVisualSettings
    zone: ZoneLinkSummary | None = None
    created_at: datetime
    updated_at: datetime

    @field_validator("created_at", "updated_at", mode="after")
    @classmethod
    def normalize_utc(cls, v: datetime) -> datetime:
        return _ensure_utc(v)


class DiagramZoneAddRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    zone_id: str = Field(min_length=1, max_length=64)
    position_x: float = 80.0
    position_y: float = 80.0
    width: float = Field(default=420.0, ge=160.0, le=5000.0)
    height: float = Field(default=280.0, ge=120.0, le=5000.0)
    visual_settings: ZoneVisualSettings = Field(default_factory=ZoneVisualSettings)

    @field_validator("zone_id")
    @classmethod
    def check_zone_id(cls, v: str) -> str:
        return _validate_identifier(v, "zone_id")

    @field_validator("position_x", "position_y", "width", "height")
    @classmethod
    def check_finite(cls, v: float) -> float:
        return _validate_finite(v, "diagram_zone geometry")


class DiagramNodeZoneLinkRequest(BaseModel):
    """Assign/clear a DiagramNode's visual grouping inside a DiagramZone (visual-only)."""

    model_config = ConfigDict(extra="forbid")

    diagram_zone_id: str | None = Field(default=None, max_length=64)

    @field_validator("diagram_zone_id")
    @classmethod
    def check_dz_id(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return _validate_identifier(v, "diagram_zone_id")


class DiagramConnectionAddRequest(BaseModel):
    """Add an existing Connection or atomically create a Connection and link its DiagramEdge."""

    model_config = ConfigDict(extra="forbid")

    existing_connection_id: str | None = Field(default=None, max_length=64)
    new_connection: ConnectionCreateRequest | None = None
    source_node_id: str | None = Field(default=None, max_length=64)
    target_node_id: str | None = Field(default=None, max_length=64)
    edge_type: EdgeType = "smoothstep"

    @field_validator("existing_connection_id", "source_node_id", "target_node_id")
    @classmethod
    def check_opt_ids(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return _validate_identifier(v, "identifier")

    @model_validator(mode="after")
    def validate_choice(self) -> DiagramConnectionAddRequest:
        has_existing = self.existing_connection_id is not None
        has_new = self.new_connection is not None
        if has_existing == has_new:
            raise ValueError(
                "Provide exactly one of 'existing_connection_id' or 'new_connection'."
            )
        return self


class DiagramEdgeConnectionLinkRequest(BaseModel):
    """Link an existing visual edge to an active Connection, or unlink by passing null."""

    model_config = ConfigDict(extra="forbid")

    connection_id: str | None = Field(default=None, max_length=64)

    @field_validator("connection_id")
    @classmethod
    def check_conn_id(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return _validate_identifier(v, "connection_id")


class DiagramNodeInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=64)
    component_id: str | None = Field(default=None, max_length=64)
    diagram_zone_id: str | None = Field(default=None, max_length=64)
    label: str = Field(min_length=1, max_length=200)
    custom_label: str | None = Field(default=None, max_length=200)
    visual_type: VisualNodeType
    position_x: float
    position_y: float
    width: float = Field(default=180.0, ge=80.0, le=1200.0)
    height: float = Field(default=72.0, ge=44.0, le=800.0)
    style_data: NodeStyleData = Field(default_factory=NodeStyleData)

    @field_validator("id")
    @classmethod
    def check_id(cls, v: str) -> str:
        return _validate_identifier(v, "node.id")

    @field_validator("component_id", "diagram_zone_id")
    @classmethod
    def check_component_id(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return _validate_identifier(v, "node reference id")

    @field_validator("label")
    @classmethod
    def strip_label(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Node label cannot be empty.")
        return cleaned

    @field_validator("custom_label")
    @classmethod
    def strip_custom_label(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        return cleaned if cleaned else None

    @field_validator("position_x", "position_y", "width", "height")
    @classmethod
    def check_finite(cls, v: float) -> float:
        return _validate_finite(v, "node geometry")


class DiagramEdgeInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=64)
    connection_id: str | None = Field(default=None, max_length=64)
    source_node_id: str = Field(min_length=1, max_length=64)
    target_node_id: str = Field(min_length=1, max_length=64)
    label: str | None = Field(default=None, max_length=200)
    edge_type: EdgeType = "smoothstep"
    animated: bool = False
    style_data: EdgeStyleData = Field(default_factory=EdgeStyleData)

    @field_validator("id", "source_node_id", "target_node_id")
    @classmethod
    def check_ids(cls, v: str) -> str:
        return _validate_identifier(v, "edge identifier")

    @field_validator("connection_id")
    @classmethod
    def check_connection_id(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return _validate_identifier(v, "edge.connection_id")


class DiagramAnnotationInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=64)
    annotation_type: AnnotationType
    position_x: float
    position_y: float
    width: float = Field(ge=4.0, le=5000.0)
    height: float = Field(ge=4.0, le=5000.0)
    content: str = Field(default="", max_length=100_000)
    style_data: AnnotationStyleData = Field(default_factory=AnnotationStyleData)
    z_index: int = Field(default=0, ge=-1000, le=1000)

    @field_validator("id")
    @classmethod
    def check_id(cls, v: str) -> str:
        return _validate_identifier(v, "annotation.id")

    @field_validator("position_x", "position_y", "width", "height")
    @classmethod
    def check_finite(cls, v: float) -> float:
        return _validate_finite(v, "annotation geometry")

    @model_validator(mode="after")
    def validate_content_for_type(self) -> DiagramAnnotationInput:
        if self.annotation_type == "text":
            if len(self.content) > 2000:
                raise ValueError("Text annotation content cannot exceed 2000 characters.")
        elif self.annotation_type in ("rectangle", "ellipse"):
            if len(self.content) > 500:
                raise ValueError("Shape annotation label cannot exceed 500 characters.")
        elif self.annotation_type == "freehand":
            try:
                parsed = json.loads(self.content)
            except json.JSONDecodeError as exc:
                raise ValueError("Freehand content must be a valid JSON path object.") from exc

            if not isinstance(parsed, dict) or not isinstance(parsed.get("points"), list):
                raise ValueError("Freehand content must contain a 'points' list.")

            points = parsed["points"]
            if len(points) < 2 or len(points) > MAX_FREEHAND_POINTS:
                raise ValueError(
                    f"Freehand path must contain between 2 and {MAX_FREEHAND_POINTS} points."
                )

            normalized_points: list[list[float]] = []
            for pt in points:
                if (
                    not isinstance(pt, list)
                    or len(pt) != 2
                    or not isinstance(pt[0], (int, float))
                    or not isinstance(pt[1], (int, float))
                    or not math.isfinite(pt[0])
                    or not math.isfinite(pt[1])
                ):
                    raise ValueError("Each freehand point must be a finite [x, y] numeric pair.")
                normalized_points.append([round(float(pt[0]), 2), round(float(pt[1]), 2)])

            # Re-serialize strictly normalized structure (strips any unexpected keys)
            self.content = json.dumps({"points": normalized_points}, separators=(",", ":"))
        return self


class DiagramContentUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    viewport: ViewportState = Field(default_factory=ViewportState)
    zones: list[DiagramZoneInput] | None = Field(default=None, max_length=500)
    nodes: list[DiagramNodeInput] = Field(default_factory=list, max_length=MAX_NODES_PER_DIAGRAM)
    edges: list[DiagramEdgeInput] = Field(default_factory=list, max_length=MAX_EDGES_PER_DIAGRAM)
    annotations: list[DiagramAnnotationInput] = Field(
        default_factory=list, max_length=MAX_ANNOTATIONS_PER_DIAGRAM
    )


def _ensure_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


class DiagramNodeResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    diagram_id: str
    component_id: str | None
    diagram_zone_id: str | None = None
    label: str
    custom_label: str | None = None
    visual_type: VisualNodeType
    position_x: float
    position_y: float
    width: float
    height: float
    style_data: NodeStyleData
    component: ComponentLinkSummary | None = None
    created_at: datetime
    updated_at: datetime

    @field_validator("created_at", "updated_at", mode="after")
    @classmethod
    def normalize_utc(cls, v: datetime) -> datetime:
        return _ensure_utc(v)


class DiagramNodeCreateRequest(BaseModel):
    """Add an existing component or create a new component and place its node atomically."""

    model_config = ConfigDict(extra="forbid")

    existing_component_id: str | None = Field(default=None, max_length=64)
    new_component: ComponentCreateRequest | None = None
    position_x: float = 160.0
    position_y: float = 140.0
    width: float = Field(default=200.0, ge=80.0, le=1200.0)
    height: float = Field(default=84.0, ge=44.0, le=800.0)
    custom_label: str | None = Field(default=None, max_length=200)

    @field_validator("existing_component_id")
    @classmethod
    def check_existing_id(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return _validate_identifier(v, "existing_component_id")

    @field_validator("position_x", "position_y", "width", "height")
    @classmethod
    def check_finite(cls, v: float) -> float:
        return _validate_finite(v, "node geometry")

    @field_validator("custom_label")
    @classmethod
    def clean_custom_label(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        return cleaned if cleaned else None

    @model_validator(mode="after")
    def validate_source_choice(self) -> DiagramNodeCreateRequest:
        has_existing = self.existing_component_id is not None
        has_new = self.new_component is not None
        if has_existing == has_new:
            raise ValueError(
                "Provide exactly one of 'existing_component_id' or 'new_component'."
            )
        return self


class DiagramNodeComponentLinkRequest(BaseModel):
    """Link an active component to an existing visual node, or unlink by passing null."""

    model_config = ConfigDict(extra="forbid")

    component_id: str | None = Field(default=None, max_length=64)

    @field_validator("component_id")
    @classmethod
    def check_component_id(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return _validate_identifier(v, "component_id")


class DiagramEdgeResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    diagram_id: str
    connection_id: str | None
    source_node_id: str
    target_node_id: str
    label: str | None
    edge_type: EdgeType
    animated: bool
    style_data: EdgeStyleData
    connection: ConnectionLinkSummary | None = None
    created_at: datetime
    updated_at: datetime

    @field_validator("created_at", "updated_at", mode="after")
    @classmethod
    def normalize_utc(cls, v: datetime) -> datetime:
        return _ensure_utc(v)


class DiagramAnnotationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    diagram_id: str
    annotation_type: AnnotationType
    position_x: float
    position_y: float
    width: float
    height: float
    content: str
    style_data: AnnotationStyleData
    z_index: int
    created_at: datetime
    updated_at: datetime

    @field_validator("created_at", "updated_at", mode="after")
    @classmethod
    def normalize_utc(cls, v: datetime) -> datetime:
        return _ensure_utc(v)


class DiagramSummaryResponse(BaseModel):
    id: str
    name: str
    description: str | None
    environment: EnvironmentType = "unspecified"
    environment_review_required: bool = False
    node_count: int
    edge_count: int
    annotation_count: int
    created_at: datetime
    updated_at: datetime

    @field_validator("created_at", "updated_at", mode="after")
    @classmethod
    def normalize_utc(cls, v: datetime) -> datetime:
        return _ensure_utc(v)


class DiagramDetailResponse(BaseModel):
    id: str
    name: str
    description: str | None
    environment: EnvironmentType = "unspecified"
    environment_review_required: bool = False
    viewport: ViewportState
    zones: list[DiagramZoneResponse] = Field(default_factory=list)
    nodes: list[DiagramNodeResponse]
    edges: list[DiagramEdgeResponse]
    annotations: list[DiagramAnnotationResponse]
    created_at: datetime
    updated_at: datetime

    @field_validator("created_at", "updated_at", mode="after")
    @classmethod
    def normalize_utc(cls, v: datetime) -> datetime:
        return _ensure_utc(v)
