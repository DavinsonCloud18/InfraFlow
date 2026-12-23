from __future__ import annotations

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.dependencies import get_db
from app.schemas.diagram import (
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
)
from app.services.diagram_service import DiagramService

router = APIRouter(prefix="/diagrams", tags=["diagrams"])


@router.get("", response_model=list[DiagramSummaryResponse], summary="List available diagrams")
def list_diagrams(db: Session = Depends(get_db)) -> list[DiagramSummaryResponse]:
    return DiagramService(db).list_diagrams()


@router.post(
    "",
    response_model=DiagramDetailResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new topology diagram",
)
def create_diagram(
    payload: DiagramCreateRequest,
    db: Session = Depends(get_db),
) -> DiagramDetailResponse:
    return DiagramService(db).create_diagram(payload)


@router.get(
    "/{diagram_id}",
    response_model=DiagramDetailResponse,
    summary="Get diagram metadata and visual canvas content",
)
def get_diagram(
    diagram_id: str,
    db: Session = Depends(get_db),
) -> DiagramDetailResponse:
    return DiagramService(db).get_diagram(diagram_id)


@router.patch(
    "/{diagram_id}",
    response_model=DiagramDetailResponse,
    summary="Update diagram metadata (name or description)",
)
def update_diagram(
    diagram_id: str,
    payload: DiagramUpdateRequest,
    db: Session = Depends(get_db),
) -> DiagramDetailResponse:
    return DiagramService(db).update_diagram(diagram_id, payload)


@router.post(
    "/{diagram_id}/environment",
    response_model=DiagramDetailResponse,
    summary="Explicitly change a topology's environment after validating all linked resources",
)
def change_diagram_environment(
    diagram_id: str,
    payload: DiagramEnvironmentChangeRequest,
    db: Session = Depends(get_db),
) -> DiagramDetailResponse:
    return DiagramService(db).change_diagram_environment(diagram_id, payload)


@router.delete(
    "/{diagram_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a diagram and all its visual elements",
)
def delete_diagram(
    diagram_id: str,
    db: Session = Depends(get_db),
) -> Response:
    DiagramService(db).delete_diagram(diagram_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put(
    "/{diagram_id}/content",
    response_model=DiagramDetailResponse,
    summary="Atomically save diagram viewport, zones, nodes, edges, and annotations",
)
def save_diagram_content(
    diagram_id: str,
    payload: DiagramContentUpdateRequest,
    db: Session = Depends(get_db),
) -> DiagramDetailResponse:
    return DiagramService(db).save_diagram_content(diagram_id, payload)


@router.post(
    "/{diagram_id}/zones",
    response_model=DiagramZoneResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add an existing active Zone container to the diagram",
)
def add_zone_to_diagram(
    diagram_id: str,
    payload: DiagramZoneAddRequest,
    db: Session = Depends(get_db),
) -> DiagramZoneResponse:
    return DiagramService(db).add_zone_to_diagram(diagram_id, payload)


@router.delete(
    "/{diagram_id}/zones/{diagram_zone_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Remove a Zone visual container from this diagram without deleting the Zone",
)
def remove_zone_from_diagram(
    diagram_id: str,
    diagram_zone_id: str,
    db: Session = Depends(get_db),
) -> Response:
    DiagramService(db).remove_zone_from_diagram(diagram_id, diagram_zone_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{diagram_id}/nodes",
    response_model=DiagramNodeResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add an existing active component or atomically create a component and place its node",
)
def add_component_node(
    diagram_id: str,
    payload: DiagramNodeCreateRequest,
    db: Session = Depends(get_db),
) -> DiagramNodeResponse:
    return DiagramService(db).add_component_node(diagram_id, payload)


@router.patch(
    "/{diagram_id}/nodes/{node_id}/component",
    response_model=DiagramNodeResponse,
    summary="Link an existing visual node to an active component, or unlink it",
)
def link_node_component(
    diagram_id: str,
    node_id: str,
    payload: DiagramNodeComponentLinkRequest,
    db: Session = Depends(get_db),
) -> DiagramNodeResponse:
    return DiagramService(db).link_node_component(diagram_id, node_id, payload)


@router.patch(
    "/{diagram_id}/nodes/{node_id}/zone",
    response_model=DiagramNodeResponse,
    summary="Set diagram-local visual grouping of a node inside a DiagramZone (visual only)",
)
def set_node_diagram_zone(
    diagram_id: str,
    node_id: str,
    payload: DiagramNodeZoneLinkRequest,
    db: Session = Depends(get_db),
) -> DiagramNodeResponse:
    return DiagramService(db).set_node_diagram_zone(diagram_id, node_id, payload)


@router.post(
    "/{diagram_id}/connections",
    response_model=DiagramEdgeResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add an existing active Connection or atomically create a Connection and link its edge",
)
def add_connection_to_diagram(
    diagram_id: str,
    payload: DiagramConnectionAddRequest,
    db: Session = Depends(get_db),
) -> DiagramEdgeResponse:
    return DiagramService(db).add_connection_to_diagram(diagram_id, payload)


@router.patch(
    "/{diagram_id}/edges/{edge_id}/connection",
    response_model=DiagramEdgeResponse,
    summary="Link an existing visual edge to an active Connection, or unlink it",
)
def link_edge_connection(
    diagram_id: str,
    edge_id: str,
    payload: DiagramEdgeConnectionLinkRequest,
    db: Session = Depends(get_db),
) -> DiagramEdgeResponse:
    return DiagramService(db).link_edge_connection(diagram_id, edge_id, payload)
