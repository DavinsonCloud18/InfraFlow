from __future__ import annotations

from uuid import uuid4

from fastapi import status
from sqlalchemy.orm import Session

from app.core.exceptions import InfraFlowError
from app.models.diagram import (
    Diagram,
    DiagramAnnotation,
    DiagramEdge,
    DiagramNode,
    DiagramZone,
    utc_now,
)
from app.models.hosting import ComponentEnvironmentAssignment
from app.repositories.component_repository import ComponentRepository
from app.repositories.connection_repository import ConnectionRepository
from app.repositories.diagram_repository import DiagramRepository
from app.repositories.zone_repository import ZoneRepository
from app.schemas.diagram import (
    DiagramAnnotationResponse,
    DiagramConnectionAddRequest,
    DiagramContentUpdateRequest,
    DiagramCreateRequest,
    DiagramDetailResponse,
    DiagramEdgeConnectionLinkRequest,
    DiagramEdgeResponse,
    DiagramEnvironmentChangeRequest,
    DiagramNodeComponentLinkRequest,
    DiagramNodeCreateRequest,
    DiagramNodeResponse,
    DiagramNodeZoneLinkRequest,
    DiagramSummaryResponse,
    DiagramUpdateRequest,
    DiagramZoneAddRequest,
    DiagramZoneResponse,
    ViewportState,
)
from app.services.component_service import (
    ComponentService,
    build_component_link_summary,
    map_component_type_to_visual_type,
)
from app.services.connection_service import ConnectionService, build_connection_link_summary
from app.services.zone_service import build_zone_link_summary


def _to_diagram_zone_response(dz: DiagramZone) -> DiagramZoneResponse:
    return DiagramZoneResponse(
        id=dz.id,
        diagram_id=dz.diagram_id,
        zone_id=dz.zone_id,
        position_x=dz.position_x,
        position_y=dz.position_y,
        width=dz.width,
        height=dz.height,
        visual_settings=dz.visual_settings,  # type: ignore[arg-type]
        zone=build_zone_link_summary(dz.zone) if dz.zone else None,
        created_at=dz.created_at,
        updated_at=dz.updated_at,
    )


def _to_node_response(node: DiagramNode) -> DiagramNodeResponse:
    return DiagramNodeResponse(
        id=node.id,
        diagram_id=node.diagram_id,
        component_id=node.component_id,
        diagram_zone_id=node.diagram_zone_id,
        label=node.label,
        custom_label=node.custom_label,
        visual_type=node.visual_type,  # type: ignore[arg-type]
        position_x=node.position_x,
        position_y=node.position_y,
        width=node.width,
        height=node.height,
        style_data=node.style_data,  # type: ignore[arg-type]
        component=build_component_link_summary(node.component) if node.component else None,
        created_at=node.created_at,
        updated_at=node.updated_at,
    )


def _to_edge_response(edge: DiagramEdge) -> DiagramEdgeResponse:
    return DiagramEdgeResponse(
        id=edge.id,
        diagram_id=edge.diagram_id,
        connection_id=edge.connection_id,
        source_node_id=edge.source_node_id,
        target_node_id=edge.target_node_id,
        label=edge.label,
        edge_type=edge.edge_type,  # type: ignore[arg-type]
        animated=edge.animated,
        style_data=edge.style_data,  # type: ignore[arg-type]
        connection=build_connection_link_summary(edge.connection) if edge.connection else None,
        created_at=edge.created_at,
        updated_at=edge.updated_at,
    )


def _to_detail_response(diagram: Diagram) -> DiagramDetailResponse:
    sorted_zones = sorted(diagram.diagram_zones, key=lambda z: (z.created_at, z.id))
    sorted_nodes = sorted(diagram.nodes, key=lambda n: (n.created_at, n.id))
    sorted_edges = sorted(diagram.edges, key=lambda e: (e.created_at, e.id))
    sorted_annotations = sorted(diagram.annotations, key=lambda a: (a.z_index, a.created_at, a.id))

    return DiagramDetailResponse(
        id=diagram.id,
        name=diagram.name,
        description=diagram.description,
        environment=diagram.environment,  # type: ignore[arg-type]
        environment_review_required=bool(diagram.environment_review_required),
        viewport=ViewportState(
            x=diagram.viewport_x,
            y=diagram.viewport_y,
            zoom=diagram.viewport_zoom,
        ),
        zones=[_to_diagram_zone_response(dz) for dz in sorted_zones],
        nodes=[_to_node_response(node) for node in sorted_nodes],
        edges=[_to_edge_response(edge) for edge in sorted_edges],
        annotations=[
            DiagramAnnotationResponse.model_validate(annotation)
            for annotation in sorted_annotations
        ],
        created_at=diagram.created_at,
        updated_at=diagram.updated_at,
    )


class DiagramService:
    """Transactional business logic for diagram lifecycle, canvas persistence, zones, and connections."""

    def __init__(self, session: Session) -> None:
        self._session = session
        self._repo = DiagramRepository(session)
        self._component_repo = ComponentRepository(session)
        self._zone_repo = ZoneRepository(session)
        self._connection_repo = ConnectionRepository(session)

    def list_diagrams(self) -> list[DiagramSummaryResponse]:
        rows = self._repo.list_summaries()
        return [
            DiagramSummaryResponse(
                id=diagram.id,
                name=diagram.name,
                description=diagram.description,
                environment=diagram.environment,  # type: ignore[arg-type]
                environment_review_required=bool(diagram.environment_review_required),
                node_count=node_count,
                edge_count=edge_count,
                annotation_count=annotation_count,
                created_at=diagram.created_at,
                updated_at=diagram.updated_at,
            )
            for diagram, node_count, edge_count, annotation_count in rows
        ]

    def create_diagram(self, payload: DiagramCreateRequest) -> DiagramDetailResponse:
        now = utc_now()
        diagram = Diagram(
            id=str(uuid4()),
            name=payload.name,
            description=payload.description,
            environment=payload.environment,
            environment_review_required=False,
            viewport_x=0.0,
            viewport_y=0.0,
            viewport_zoom=1.0,
            created_at=now,
            updated_at=now,
        )
        self._repo.add(diagram)
        self._session.commit()

        loaded = self._repo.get_by_id_with_content(diagram.id)
        if loaded is None:
            raise InfraFlowError(
                "Created diagram could not be reloaded.",
                code="DATABASE_ERROR",
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        return _to_detail_response(loaded)

    def get_diagram(self, diagram_id: str) -> DiagramDetailResponse:
        diagram = self._repo.get_by_id_with_content(diagram_id)
        if diagram is None:
            raise InfraFlowError(
                "Diagram not found.",
                code="DIAGRAM_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        return _to_detail_response(diagram)

    def update_diagram(
        self, diagram_id: str, payload: DiagramUpdateRequest
    ) -> DiagramDetailResponse:
        diagram = self._repo.get_by_id_with_content(diagram_id)
        if diagram is None:
            raise InfraFlowError(
                "Diagram not found.",
                code="DIAGRAM_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        fields_set = payload.model_fields_set
        if "name" in fields_set and payload.name is not None:
            diagram.name = payload.name
        if "description" in fields_set:
            diagram.description = payload.description
        diagram.updated_at = utc_now()

        self._session.commit()
        return _to_detail_response(diagram)

    def _require_component_assignment_for_diagram(
        self, diagram: Diagram, component_id: str, component_name: str
    ) -> str | None:
        """Enforce backend Environment Isolation: component must have an active assignment matching diagram.environment."""
        from sqlalchemy import select

        if diagram.environment_review_required:
            raise InfraFlowError(
                "This topology contains mixed environments and requires explicit environment review before adding resources.",
                code="ENVIRONMENT_REVIEW_REQUIRED",
                status_code=status.HTTP_409_CONFLICT,
            )

        stmt = select(ComponentEnvironmentAssignment).where(
            ComponentEnvironmentAssignment.component_id == component_id,
            ComponentEnvironmentAssignment.status == "active",
        )
        active_asgns = list(self._session.scalars(stmt))
        if diagram.environment == "unspecified":
            return active_asgns[0].id if active_asgns else None

        match = next((a for a in active_asgns if a.environment == diagram.environment), None)
        if match is None:
            raise InfraFlowError(
                f"Component '{component_name}' does not have an active environment assignment for '{diagram.environment}'.",
                code="ENVIRONMENT_MISMATCH",
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            )
        return match.id

    def change_diagram_environment(
        self, diagram_id: str, payload: DiagramEnvironmentChangeRequest
    ) -> DiagramDetailResponse:
        """Explicitly change topology environment only if ALL linked components, zones, and connections are compatible."""
        from sqlalchemy import select

        diagram = self._repo.get_by_id_with_content(diagram_id)
        if diagram is None:
            raise InfraFlowError(
                "Diagram not found.",
                code="DIAGRAM_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        target_env = payload.environment
        conflicts: list[dict[str, str]] = []

        # Validate all linked Zones
        for dz in diagram.diagram_zones:
            if dz.zone is not None and target_env != "unspecified" and dz.zone.environment != target_env:
                conflicts.append(
                    {
                        "field": "zone",
                        "message": f"Zone '{dz.zone.name}' belongs to '{dz.zone.environment}', not '{target_env}'.",
                    }
                )

        # Validate all linked Components have active assignment in target_env
        resolved_node_asgn: dict[str, str | None] = {}
        for node in diagram.nodes:
            if node.component_id is None:
                continue
            asgns = list(
                self._session.scalars(
                    select(ComponentEnvironmentAssignment).where(
                        ComponentEnvironmentAssignment.component_id == node.component_id,
                        ComponentEnvironmentAssignment.status == "active",
                    )
                )
            )
            if target_env == "unspecified":
                resolved_node_asgn[node.id] = asgns[0].id if asgns else None
            else:
                match = next((a for a in asgns if a.environment == target_env), None)
                if match is None:
                    comp_name = node.component.name if node.component else node.label
                    conflicts.append(
                        {
                            "field": "component",
                            "message": f"Component '{comp_name}' is not assigned to '{target_env}'.",
                        }
                    )
                else:
                    resolved_node_asgn[node.id] = match.id

        # Validate all linked Connections
        for edge in diagram.edges:
            if edge.connection is not None and target_env != "unspecified":
                if edge.connection.environment != target_env:
                    conn_label = edge.connection.name or edge.connection.id
                    conflicts.append(
                        {
                            "field": "connection",
                            "message": f"Connection '{conn_label}' belongs to '{edge.connection.environment}', not '{target_env}'.",
                        }
                    )

        if conflicts:
            raise InfraFlowError(
                f"Cannot change topology environment to '{target_env}' because {len(conflicts)} linked resource(s) are incompatible.",
                code="ENVIRONMENT_CHANGE_CONFLICT",
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                details=conflicts,
            )

        now = utc_now()
        diagram.environment = target_env
        diagram.environment_review_required = False
        for node in diagram.nodes:
            if node.id in resolved_node_asgn:
                node.environment_assignment_id = resolved_node_asgn[node.id]
        diagram.updated_at = now
        self._session.commit()
        self._session.expire_all()
        return self.get_diagram(diagram_id)

    def delete_diagram(self, diagram_id: str) -> None:
        diagram = self._repo.get_by_id(diagram_id)
        if diagram is None:
            raise InfraFlowError(
                "Diagram not found.",
                code="DIAGRAM_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        # Deleting a diagram cascades only visual elements, never inventory components, zones, or connections
        self._repo.delete(diagram)
        self._session.commit()

    def add_zone_to_diagram(
        self, diagram_id: str, payload: DiagramZoneAddRequest
    ) -> DiagramZoneResponse:
        diagram = self._repo.get_by_id_with_content(diagram_id)
        if diagram is None:
            raise InfraFlowError(
                "Diagram not found.",
                code="DIAGRAM_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        zone = self._zone_repo.get_by_id(payload.zone_id)
        if zone is None:
            raise InfraFlowError(
                "Referenced zone does not exist.",
                code="ZONE_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        if zone.status != "active":
            raise InfraFlowError(
                f"Archived zone '{zone.name}' cannot be added to a diagram. Restore it first.",
                code="ARCHIVED_ZONE_NOT_ALLOWED",
                status_code=status.HTTP_409_CONFLICT,
            )

        if any(existing.zone_id == zone.id for existing in diagram.diagram_zones):
            raise InfraFlowError(
                f"Zone '{zone.name}' is already represented in this diagram.",
                code="DUPLICATE_DIAGRAM_ZONE",
                status_code=status.HTTP_409_CONFLICT,
            )

        if diagram.environment_review_required:
            raise InfraFlowError(
                "This topology requires environment review before adding Zones.",
                code="ENVIRONMENT_REVIEW_REQUIRED",
                status_code=status.HTTP_409_CONFLICT,
            )
        if diagram.environment != "unspecified" and zone.environment != diagram.environment:
            raise InfraFlowError(
                f"Zone '{zone.name}' ({zone.environment}) cannot be added to a '{diagram.environment}' topology.",
                code="ENVIRONMENT_MISMATCH",
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            )

        now = utc_now()
        dz = DiagramZone(
            id=f"dzone_{uuid4().hex[:16]}",
            diagram_id=diagram.id,
            zone_id=zone.id,
            position_x=payload.position_x,
            position_y=payload.position_y,
            width=payload.width,
            height=payload.height,
            visual_settings=payload.visual_settings.model_dump(exclude_none=True),
            created_at=now,
            updated_at=now,
        )
        try:
            self._session.add(dz)
            diagram.updated_at = now
            self._session.commit()
            self._session.expire_all()
        except Exception:
            self._session.rollback()
            raise

        reloaded = self._repo.get_diagram_zone(diagram_id, dz.id)
        if reloaded is None:
            raise InfraFlowError(
                "Created diagram zone could not be reloaded.",
                code="DATABASE_ERROR",
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        return _to_diagram_zone_response(reloaded)

    def remove_zone_from_diagram(self, diagram_id: str, diagram_zone_id: str) -> None:
        """Remove a visual DiagramZone without deleting the underlying Zone or component assignments."""
        diagram = self._repo.get_by_id(diagram_id)
        if diagram is None:
            raise InfraFlowError(
                "Diagram not found.",
                code="DIAGRAM_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        dz = self._repo.get_diagram_zone(diagram_id, diagram_zone_id)
        if dz is None:
            raise InfraFlowError(
                "Diagram zone not found in this diagram.",
                code="DIAGRAM_ZONE_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        try:
            self._session.delete(dz)
            diagram.updated_at = utc_now()
            self._session.commit()
        except Exception:
            self._session.rollback()
            raise

    def set_node_diagram_zone(
        self,
        diagram_id: str,
        node_id: str,
        payload: DiagramNodeZoneLinkRequest,
    ) -> DiagramNodeResponse:
        """Update diagram-local visual grouping ONLY — never mutates InfrastructureComponent.zone_id."""
        diagram = self._repo.get_by_id(diagram_id)
        if diagram is None:
            raise InfraFlowError(
                "Diagram not found.",
                code="DIAGRAM_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        node = self._repo.get_node_in_diagram(diagram_id, node_id)
        if node is None:
            raise InfraFlowError(
                "Diagram node not found in this diagram.",
                code="NODE_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        if payload.diagram_zone_id is not None:
            dz = self._repo.get_diagram_zone(diagram_id, payload.diagram_zone_id)
            if dz is None:
                raise InfraFlowError(
                    "Referenced diagram zone does not exist in this diagram.",
                    code="DIAGRAM_ZONE_NOT_FOUND",
                    status_code=status.HTTP_404_NOT_FOUND,
                )

        now = utc_now()
        try:
            node.diagram_zone_id = payload.diagram_zone_id
            node.updated_at = now
            diagram.updated_at = now
            self._session.commit()
            self._session.expire_all()
        except Exception:
            self._session.rollback()
            raise

        reloaded = self._repo.get_node_in_diagram(diagram_id, node_id)
        if reloaded is None:
            raise InfraFlowError(
                "Updated diagram node could not be reloaded.",
                code="DATABASE_ERROR",
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        return _to_node_response(reloaded)

    def add_component_node(
        self, diagram_id: str, payload: DiagramNodeCreateRequest
    ) -> DiagramNodeResponse:
        """Place an existing active component or atomically create a component and its node."""
        diagram = self._repo.get_by_id(diagram_id)
        if diagram is None:
            raise InfraFlowError(
                "Diagram not found.",
                code="DIAGRAM_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        now = utc_now()
        try:
            if payload.existing_component_id is not None:
                component = self._component_repo.get_by_id_with_details(
                    payload.existing_component_id
                )
                if component is None:
                    raise InfraFlowError(
                        "Referenced infrastructure component does not exist.",
                        code="INVALID_COMPONENT_REFERENCE",
                        status_code=status.HTTP_404_NOT_FOUND,
                    )
                if component.status != "active":
                    raise InfraFlowError(
                        "Archived components cannot be added to diagrams. Restore the component first.",
                        code="ARCHIVED_COMPONENT_NOT_ALLOWED",
                        status_code=status.HTTP_409_CONFLICT,
                    )
            else:
                assert payload.new_component is not None
                component_service = ComponentService(self._session)
                component = component_service.create_component_in_session(payload.new_component)

            assignment_id = self._require_component_assignment_for_diagram(
                diagram, component.id, component.name
            )

            node = DiagramNode(
                id=f"node_{uuid4().hex[:16]}",
                diagram_id=diagram.id,
                component_id=component.id,
                environment_assignment_id=assignment_id,
                label=component.name,
                custom_label=payload.custom_label,
                visual_type=map_component_type_to_visual_type(component.component_type),
                position_x=payload.position_x,
                position_y=payload.position_y,
                width=payload.width,
                height=payload.height,
                style_data={},
                created_at=now,
                updated_at=now,
            )
            self._session.add(node)
            diagram.updated_at = now
            self._session.commit()
            self._session.expire_all()
        except Exception:
            self._session.rollback()
            raise

        reloaded = self._repo.get_node_in_diagram(diagram_id, node.id)
        if reloaded is None:
            raise InfraFlowError(
                "Created diagram node could not be reloaded.",
                code="DATABASE_ERROR",
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        return _to_node_response(reloaded)

    def link_node_component(
        self,
        diagram_id: str,
        node_id: str,
        payload: DiagramNodeComponentLinkRequest,
    ) -> DiagramNodeResponse:
        """Link an existing visual node to an active component, or unlink while preserving both."""
        diagram = self._repo.get_by_id(diagram_id)
        if diagram is None:
            raise InfraFlowError(
                "Diagram not found.",
                code="DIAGRAM_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        node = self._repo.get_node_in_diagram(diagram_id, node_id)
        if node is None:
            raise InfraFlowError(
                "Diagram node not found in this diagram.",
                code="NODE_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        now = utc_now()
        try:
            if payload.component_id is None:
                if node.component is not None and not node.label.strip():
                    node.label = node.component.name
                node.component_id = None
                node.component = None
                node.custom_label = None
            else:
                component = self._component_repo.get_by_id(payload.component_id)
                if component is None:
                    raise InfraFlowError(
                        "Referenced infrastructure component does not exist.",
                        code="INVALID_COMPONENT_REFERENCE",
                        status_code=status.HTTP_404_NOT_FOUND,
                    )
                if component.status != "active" and node.component_id != component.id:
                    raise InfraFlowError(
                        "Archived components cannot be newly linked to a diagram node.",
                        code="ARCHIVED_COMPONENT_NOT_ALLOWED",
                        status_code=status.HTTP_409_CONFLICT,
                    )
                assignment_id = self._require_component_assignment_for_diagram(
                    diagram, component.id, component.name
                )
                node.component_id = component.id
                node.environment_assignment_id = assignment_id
                node.label = component.name
                node.visual_type = map_component_type_to_visual_type(component.component_type)

            node.updated_at = now
            diagram.updated_at = now
            self._session.commit()
            self._session.expire_all()
        except Exception:
            self._session.rollback()
            raise

        reloaded = self._repo.get_node_in_diagram(diagram_id, node_id)
        if reloaded is None:
            raise InfraFlowError(
                "Updated diagram node could not be reloaded.",
                code="DATABASE_ERROR",
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        return _to_node_response(reloaded)

    def add_connection_to_diagram(
        self, diagram_id: str, payload: DiagramConnectionAddRequest
    ) -> DiagramEdgeResponse:
        """Add an existing active Connection or atomically create a Connection and link a DiagramEdge."""
        diagram = self._repo.get_by_id_with_content(diagram_id)
        if diagram is None:
            raise InfraFlowError(
                "Diagram not found.",
                code="DIAGRAM_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        now = utc_now()
        try:
            if payload.existing_connection_id is not None:
                conn = self._connection_repo.get_by_id_with_details(payload.existing_connection_id)
                if conn is None:
                    raise InfraFlowError(
                        "Referenced connection does not exist.",
                        code="CONNECTION_NOT_FOUND",
                        status_code=status.HTTP_404_NOT_FOUND,
                    )
                if conn.status != "active":
                    raise InfraFlowError(
                        "Archived connections cannot be added to a diagram. Restore it first.",
                        code="ARCHIVED_CONNECTION_NOT_ALLOWED",
                        status_code=status.HTTP_409_CONFLICT,
                    )
            else:
                assert payload.new_connection is not None
                conn_service = ConnectionService(self._session)
                conn = conn_service.create_connection_in_session(payload.new_connection)

            if diagram.environment_review_required:
                raise InfraFlowError(
                    "This topology requires environment review before adding Connections.",
                    code="ENVIRONMENT_REVIEW_REQUIRED",
                    status_code=status.HTTP_409_CONFLICT,
                )
            if diagram.environment != "unspecified" and conn.environment != diagram.environment:
                raise InfraFlowError(
                    f"Connection ({conn.environment}) cannot be added to a '{diagram.environment}' topology.",
                    code="ENVIRONMENT_MISMATCH",
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                )

            # Resolve endpoint nodes in this diagram (both endpoint components MUST exist on canvas!)
            nodes_by_id = {n.id: n for n in diagram.nodes}
            source_node = (
                nodes_by_id.get(payload.source_node_id)
                if payload.source_node_id
                else next(
                    (n for n in diagram.nodes if n.component_id == conn.source_component_id),
                    None,
                )
            )
            target_node = (
                nodes_by_id.get(payload.target_node_id)
                if payload.target_node_id
                else next(
                    (n for n in diagram.nodes if n.component_id == conn.destination_component_id),
                    None,
                )
            )

            missing_details: list[dict[str, str]] = []
            if source_node is None or source_node.component_id != conn.source_component_id:
                missing_details.append(
                    {
                        "field": "source_component_id",
                        "message": f"Source component '{conn.source_component_id}' is not present on this diagram.",
                    }
                )
            if target_node is None or target_node.component_id != conn.destination_component_id:
                missing_details.append(
                    {
                        "field": "destination_component_id",
                        "message": f"Destination component '{conn.destination_component_id}' is not present on this diagram.",
                    }
                )
            if missing_details:
                raise InfraFlowError(
                    "Both source and destination components must be represented on the diagram before adding this connection.",
                    code="MISSING_ENDPOINT_NODES",
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    details=missing_details,
                )

            assert source_node is not None and target_node is not None
            edge = DiagramEdge(
                id=f"edge_{uuid4().hex[:16]}",
                diagram_id=diagram.id,
                connection_id=conn.id,
                source_node_id=source_node.id,
                target_node_id=target_node.id,
                label=conn.name,
                edge_type=payload.edge_type,
                animated=False,
                style_data={"stroke_color": "#475569", "stroke_width": 2, "stroke_style": "solid"},
                created_at=now,
                updated_at=now,
            )
            self._session.add(edge)
            diagram.updated_at = now
            self._session.commit()
            self._session.expire_all()
        except Exception:
            self._session.rollback()
            raise

        reloaded = self._repo.get_edge_in_diagram(diagram_id, edge.id)
        if reloaded is None:
            raise InfraFlowError(
                "Created diagram edge could not be reloaded.",
                code="DATABASE_ERROR",
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        return _to_edge_response(reloaded)

    def link_edge_connection(
        self,
        diagram_id: str,
        edge_id: str,
        payload: DiagramEdgeConnectionLinkRequest,
    ) -> DiagramEdgeResponse:
        """Link an existing visual edge to an active Connection, or unlink without deleting either."""
        diagram = self._repo.get_by_id_with_content(diagram_id)
        if diagram is None:
            raise InfraFlowError(
                "Diagram not found.",
                code="DIAGRAM_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        edge = self._repo.get_edge_in_diagram(diagram_id, edge_id)
        if edge is None:
            raise InfraFlowError(
                "Diagram edge not found in this diagram.",
                code="EDGE_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        now = utc_now()
        try:
            if payload.connection_id is None:
                edge.connection_id = None
                edge.connection = None
            else:
                conn = self._connection_repo.get_by_id(payload.connection_id)
                if conn is None:
                    raise InfraFlowError(
                        "Referenced connection does not exist.",
                        code="CONNECTION_NOT_FOUND",
                        status_code=status.HTTP_404_NOT_FOUND,
                    )
                if conn.status != "active" and edge.connection_id != conn.id:
                    raise InfraFlowError(
                        "Archived connections cannot be newly linked to an edge.",
                        code="ARCHIVED_CONNECTION_NOT_ALLOWED",
                        status_code=status.HTTP_409_CONFLICT,
                    )

                nodes_by_id = {n.id: n for n in diagram.nodes}
                src_node = nodes_by_id.get(edge.source_node_id)
                dst_node = nodes_by_id.get(edge.target_node_id)
                if (
                    src_node is None
                    or dst_node is None
                    or src_node.component_id != conn.source_component_id
                    or dst_node.component_id != conn.destination_component_id
                ):
                    raise InfraFlowError(
                        "Edge endpoints do not match the selected connection's source and destination components.",
                        code="CONNECTION_ENDPOINT_MISMATCH",
                        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    )
                edge.connection_id = conn.id

            edge.updated_at = now
            diagram.updated_at = now
            self._session.commit()
            self._session.expire_all()
        except Exception:
            self._session.rollback()
            raise

        reloaded = self._repo.get_edge_in_diagram(diagram_id, edge_id)
        if reloaded is None:
            raise InfraFlowError(
                "Updated diagram edge could not be reloaded.",
                code="DATABASE_ERROR",
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        return _to_edge_response(reloaded)

    def save_diagram_content(
        self, diagram_id: str, payload: DiagramContentUpdateRequest
    ) -> DiagramDetailResponse:
        diagram = self._repo.get_by_id_with_content(diagram_id)
        if diagram is None:
            raise InfraFlowError(
                "Diagram not found.",
                code="DIAGRAM_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        existing_zones = {dz.id: dz for dz in diagram.diagram_zones}
        existing_nodes = {node.id: node for node in diagram.nodes}
        existing_edges = {edge.id: edge for edge in diagram.edges}
        self._validate_content_integrity(
            diagram_id, payload, existing_zones, existing_nodes, existing_edges
        )

        now = utc_now()
        try:
            existing_annotations = {ann.id: ann for ann in diagram.annotations}

            incoming_node_ids = {node.id for node in payload.nodes}
            incoming_edge_ids = {edge.id for edge in payload.edges}
            incoming_annotation_ids = {ann.id for ann in payload.annotations}

            # 1. Remove deleted edges first (respects FK to diagram_nodes)
            for edge_id, edge in list(existing_edges.items()):
                if edge_id not in incoming_edge_ids:
                    self._session.delete(edge)
                    diagram.edges.remove(edge)

            # 2. Remove deleted nodes
            for node_id, node in list(existing_nodes.items()):
                if node_id not in incoming_node_ids:
                    self._session.delete(node)
                    diagram.nodes.remove(node)

            # 3. Remove deleted annotations
            for ann_id, ann in list(existing_annotations.items()):
                if ann_id not in incoming_annotation_ids:
                    self._session.delete(ann)
                    diagram.annotations.remove(ann)

            # 4. Sync diagram zones if provided (if None, preserve existing zones for Phase 1/2 compat)
            if payload.zones is not None:
                incoming_dz_ids = {z.id for z in payload.zones}
                for dz_id, dz in list(existing_zones.items()):
                    if dz_id not in incoming_dz_ids:
                        self._session.delete(dz)
                        diagram.diagram_zones.remove(dz)

                self._session.flush()

                for dz_in in payload.zones:
                    vs_dict = dz_in.visual_settings.model_dump(exclude_none=True)
                    existing_dz = existing_zones.get(dz_in.id)
                    if existing_dz is not None:
                        existing_dz.zone_id = dz_in.zone_id
                        existing_dz.position_x = dz_in.position_x
                        existing_dz.position_y = dz_in.position_y
                        existing_dz.width = dz_in.width
                        existing_dz.height = dz_in.height
                        existing_dz.visual_settings = vs_dict
                        existing_dz.updated_at = now
                    else:
                        diagram.diagram_zones.append(
                            DiagramZone(
                                id=dz_in.id,
                                diagram_id=diagram.id,
                                zone_id=dz_in.zone_id,
                                position_x=dz_in.position_x,
                                position_y=dz_in.position_y,
                                width=dz_in.width,
                                height=dz_in.height,
                                visual_settings=vs_dict,
                                created_at=now,
                                updated_at=now,
                            )
                        )

            self._session.flush()

            # 5. Upsert nodes (preserving stable IDs, custom_label, diagram_zone_id, created_at)
            for node_in in payload.nodes:
                style_dict = node_in.style_data.model_dump(exclude_none=True)
                existing = existing_nodes.get(node_in.id)
                if existing is not None:
                    existing.component_id = node_in.component_id
                    existing.diagram_zone_id = node_in.diagram_zone_id
                    existing.label = node_in.label
                    existing.custom_label = node_in.custom_label
                    existing.visual_type = node_in.visual_type
                    existing.position_x = node_in.position_x
                    existing.position_y = node_in.position_y
                    existing.width = node_in.width
                    existing.height = node_in.height
                    existing.style_data = style_dict
                    existing.updated_at = now
                else:
                    diagram.nodes.append(
                        DiagramNode(
                            id=node_in.id,
                            diagram_id=diagram.id,
                            component_id=node_in.component_id,
                            diagram_zone_id=node_in.diagram_zone_id,
                            label=node_in.label,
                            custom_label=node_in.custom_label,
                            visual_type=node_in.visual_type,
                            position_x=node_in.position_x,
                            position_y=node_in.position_y,
                            width=node_in.width,
                            height=node_in.height,
                            style_data=style_dict,
                            created_at=now,
                            updated_at=now,
                        )
                    )

            self._session.flush()

            # 6. Upsert edges (preserving connection_id and created_at)
            for edge_in in payload.edges:
                style_dict = edge_in.style_data.model_dump(exclude_none=True)
                existing_edge = existing_edges.get(edge_in.id)
                if existing_edge is not None:
                    existing_edge.connection_id = edge_in.connection_id
                    existing_edge.source_node_id = edge_in.source_node_id
                    existing_edge.target_node_id = edge_in.target_node_id
                    existing_edge.label = edge_in.label
                    existing_edge.edge_type = edge_in.edge_type
                    existing_edge.animated = edge_in.animated
                    existing_edge.style_data = style_dict
                    existing_edge.updated_at = now
                else:
                    diagram.edges.append(
                        DiagramEdge(
                            id=edge_in.id,
                            diagram_id=diagram.id,
                            connection_id=edge_in.connection_id,
                            source_node_id=edge_in.source_node_id,
                            target_node_id=edge_in.target_node_id,
                            label=edge_in.label,
                            edge_type=edge_in.edge_type,
                            animated=edge_in.animated,
                            style_data=style_dict,
                            created_at=now,
                            updated_at=now,
                        )
                    )

            # 7. Upsert annotations
            for ann_in in payload.annotations:
                style_dict = ann_in.style_data.model_dump(exclude_none=True)
                existing_ann = existing_annotations.get(ann_in.id)
                if existing_ann is not None:
                    existing_ann.annotation_type = ann_in.annotation_type
                    existing_ann.position_x = ann_in.position_x
                    existing_ann.position_y = ann_in.position_y
                    existing_ann.width = ann_in.width
                    existing_ann.height = ann_in.height
                    existing_ann.content = ann_in.content
                    existing_ann.style_data = style_dict
                    existing_ann.z_index = ann_in.z_index
                    existing_ann.updated_at = now
                else:
                    diagram.annotations.append(
                        DiagramAnnotation(
                            id=ann_in.id,
                            diagram_id=diagram.id,
                            annotation_type=ann_in.annotation_type,
                            position_x=ann_in.position_x,
                            position_y=ann_in.position_y,
                            width=ann_in.width,
                            height=ann_in.height,
                            content=ann_in.content,
                            style_data=style_dict,
                            z_index=ann_in.z_index,
                            created_at=now,
                            updated_at=now,
                        )
                    )

            diagram.viewport_x = payload.viewport.x
            diagram.viewport_y = payload.viewport.y
            diagram.viewport_zoom = payload.viewport.zoom
            diagram.updated_at = now

            self._session.commit()
            self._session.expire_all()
        except Exception:
            self._session.rollback()
            raise

        refreshed = self._repo.get_by_id_with_content(diagram_id)
        if refreshed is None:
            raise InfraFlowError(
                "Saved diagram could not be reloaded.",
                code="DATABASE_ERROR",
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        return _to_detail_response(refreshed)

    def _validate_content_integrity(
        self,
        diagram_id: str,
        payload: DiagramContentUpdateRequest,
        existing_zones: dict[str, DiagramZone],
        existing_nodes: dict[str, DiagramNode],
        existing_edges: dict[str, DiagramEdge],
    ) -> None:
        # Validate diagram zones if provided
        active_dz_ids: set[str] = (
            set(existing_zones.keys()) if payload.zones is None else set()
        )
        if payload.zones is not None:
            referenced_zone_ids: set[str] = set()
            for dz in payload.zones:
                if dz.id in active_dz_ids:
                    raise InfraFlowError(
                        "Duplicate diagram zone ID in payload.",
                        code="DUPLICATE_ENTITY_ID",
                        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    )
                active_dz_ids.add(dz.id)
                referenced_zone_ids.add(dz.zone_id)

            if referenced_zone_ids:
                found_zones = self._zone_repo.get_by_ids(referenced_zone_ids)
                if referenced_zone_ids - set(found_zones.keys()):
                    raise InfraFlowError(
                        "One or more diagram zones reference non-existent zones.",
                        code="ZONE_NOT_FOUND",
                        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    )
                for dz in payload.zones:
                    zone_obj = found_zones[dz.zone_id]
                    prev_dz = existing_zones.get(dz.id)
                    if zone_obj.status != "active" and (
                        prev_dz is None or prev_dz.zone_id != dz.zone_id
                    ):
                        raise InfraFlowError(
                            "Archived zones cannot be newly added to diagrams.",
                            code="ARCHIVED_ZONE_NOT_ALLOWED",
                            status_code=status.HTTP_409_CONFLICT,
                        )

            foreign_dz = self._repo.find_foreign_diagram_zone_ids(diagram_id, active_dz_ids)
            if foreign_dz:
                raise InfraFlowError(
                    "One or more diagram zone IDs belong to another diagram.",
                    code="CROSS_DIAGRAM_REFERENCE",
                    status_code=status.HTTP_409_CONFLICT,
                )

        # Validate nodes
        node_ids: set[str] = set()
        referenced_component_ids: set[str] = set()
        for node in payload.nodes:
            if node.id in node_ids:
                raise InfraFlowError(
                    "Duplicate node ID in diagram payload.",
                    code="DUPLICATE_ENTITY_ID",
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    details=[{"field": "nodes", "message": f"Duplicate node id '{node.id}'."}],
                )
            node_ids.add(node.id)
            if node.component_id is not None:
                referenced_component_ids.add(node.component_id)
            if node.diagram_zone_id is not None and node.diagram_zone_id not in active_dz_ids:
                raise InfraFlowError(
                    "Node references a diagram zone that does not belong to this diagram.",
                    code="INVALID_DIAGRAM_ZONE_REFERENCE",
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                )

        if referenced_component_ids:
            found_components = self._component_repo.get_by_ids(referenced_component_ids)
            if referenced_component_ids - set(found_components.keys()):
                raise InfraFlowError(
                    "One or more nodes reference non-existent infrastructure components.",
                    code="INVALID_COMPONENT_REFERENCE",
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                )
            for node in payload.nodes:
                if node.component_id is None:
                    continue
                comp = found_components[node.component_id]
                prev_node = existing_nodes.get(node.id)
                already_linked_to_same = (
                    prev_node is not None and prev_node.component_id == node.component_id
                )
                if comp.status != "active" and not already_linked_to_same:
                    raise InfraFlowError(
                        "Archived components cannot be newly linked to diagram nodes.",
                        code="ARCHIVED_COMPONENT_NOT_ALLOWED",
                        status_code=status.HTTP_409_CONFLICT,
                    )

        # Validate edges & connection references
        edge_ids: set[str] = set()
        referenced_conn_ids: set[str] = set()
        for edge in payload.edges:
            if edge.id in edge_ids:
                raise InfraFlowError(
                    "Duplicate edge ID in diagram payload.",
                    code="DUPLICATE_ENTITY_ID",
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    details=[{"field": "edges", "message": f"Duplicate edge id '{edge.id}'."}],
                )
            edge_ids.add(edge.id)

            if edge.source_node_id not in node_ids or edge.target_node_id not in node_ids:
                raise InfraFlowError(
                    "Edge endpoints must reference valid nodes within the same diagram.",
                    code="INVALID_EDGE_REFERENCE",
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    details=[
                        {
                            "field": f"edges.{edge.id}",
                            "message": "Edge source_node_id and target_node_id must exist in this diagram.",
                        }
                    ],
                )
            if edge.connection_id is not None:
                referenced_conn_ids.add(edge.connection_id)

        if referenced_conn_ids:
            found_conns = self._connection_repo.get_by_ids(referenced_conn_ids)
            if referenced_conn_ids - set(found_conns.keys()):
                raise InfraFlowError(
                    "One or more edges reference non-existent connections.",
                    code="INVALID_CONNECTION_REFERENCE",
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                )
            for edge in payload.edges:
                if edge.connection_id is None:
                    continue
                conn = found_conns[edge.connection_id]
                prev_edge = existing_edges.get(edge.id)
                already_linked = (
                    prev_edge is not None and prev_edge.connection_id == edge.connection_id
                )
                if conn.status != "active" and not already_linked:
                    raise InfraFlowError(
                        "Archived connections cannot be newly linked to diagram edges.",
                        code="ARCHIVED_CONNECTION_NOT_ALLOWED",
                        status_code=status.HTTP_409_CONFLICT,
                    )

        annotation_ids: set[str] = set()
        for annotation in payload.annotations:
            if annotation.id in annotation_ids:
                raise InfraFlowError(
                    "Duplicate annotation ID in diagram payload.",
                    code="DUPLICATE_ENTITY_ID",
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    details=[
                        {
                            "field": "annotations",
                            "message": f"Duplicate annotation id '{annotation.id}'.",
                        }
                    ],
                )
            annotation_ids.add(annotation.id)

        # Prevent cross-diagram ID hijacking / references
        if self._repo.find_foreign_node_ids(diagram_id, node_ids):
            raise InfraFlowError(
                "One or more node IDs belong to another diagram.",
                code="CROSS_DIAGRAM_REFERENCE",
                status_code=status.HTTP_409_CONFLICT,
            )
        if self._repo.find_foreign_edge_ids(diagram_id, edge_ids):
            raise InfraFlowError(
                "One or more edge IDs belong to another diagram.",
                code="CROSS_DIAGRAM_REFERENCE",
                status_code=status.HTTP_409_CONFLICT,
            )
        if self._repo.find_foreign_annotation_ids(diagram_id, annotation_ids):
            raise InfraFlowError(
                "One or more annotation IDs belong to another diagram.",
                code="CROSS_DIAGRAM_REFERENCE",
                status_code=status.HTTP_409_CONFLICT,
            )
