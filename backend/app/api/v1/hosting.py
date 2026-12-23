from __future__ import annotations

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.dependencies import get_db
from app.schemas.hosting import (
    ComponentEnvironmentAssignmentCreateRequest,
    ComponentEnvironmentAssignmentResponse,
    ComponentEnvironmentAssignmentUpdateRequest,
    ComponentHostingSummaryResponse,
    HostingRelationshipCreateRequest,
    HostingRelationshipResponse,
    HostingRelationshipUpdateRequest,
)
from app.services.hosting_service import HostingService

router = APIRouter(tags=["hosting-and-environments"])


@router.get(
    "/components/{component_id}/assignments",
    response_model=list[ComponentEnvironmentAssignmentResponse],
    summary="List environment assignments for an infrastructure component",
)
def list_component_assignments(
    component_id: str,
    db: Session = Depends(get_db),
) -> list[ComponentEnvironmentAssignmentResponse]:
    return HostingService(db).list_assignments(component_id)


@router.post(
    "/components/{component_id}/assignments",
    response_model=ComponentEnvironmentAssignmentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Assign an infrastructure component to an environment",
)
def create_component_assignment(
    component_id: str,
    payload: ComponentEnvironmentAssignmentCreateRequest,
    db: Session = Depends(get_db),
) -> ComponentEnvironmentAssignmentResponse:
    return HostingService(db).create_assignment(component_id, payload)


@router.patch(
    "/components/{component_id}/assignments/{assignment_id}",
    response_model=ComponentEnvironmentAssignmentResponse,
    summary="Update environment-specific properties (zone, owner, description) on an assignment",
)
def update_component_assignment(
    component_id: str,
    assignment_id: str,
    payload: ComponentEnvironmentAssignmentUpdateRequest,
    db: Session = Depends(get_db),
) -> ComponentEnvironmentAssignmentResponse:
    return HostingService(db).update_assignment(component_id, assignment_id, payload)


@router.post(
    "/components/{component_id}/assignments/{assignment_id}/archive",
    response_model=ComponentEnvironmentAssignmentResponse,
    summary="Archive an environment assignment without archiving the underlying component",
)
def archive_component_assignment(
    component_id: str,
    assignment_id: str,
    db: Session = Depends(get_db),
) -> ComponentEnvironmentAssignmentResponse:
    return HostingService(db).archive_assignment(component_id, assignment_id)


@router.post(
    "/components/{component_id}/assignments/{assignment_id}/restore",
    response_model=ComponentEnvironmentAssignmentResponse,
    summary="Restore an archived environment assignment",
)
def restore_component_assignment(
    component_id: str,
    assignment_id: str,
    db: Session = Depends(get_db),
) -> ComponentEnvironmentAssignmentResponse:
    return HostingService(db).restore_assignment(component_id, assignment_id)


@router.get(
    "/hosting/relationships",
    response_model=list[HostingRelationshipResponse],
    summary="List explicit infrastructure hosting relationships",
)
def list_hosting_relationships(
    host_component_id: str | None = Query(default=None),
    hosted_component_id: str | None = Query(default=None),
    status_filter: str = Query(default="active", alias="status"),
    db: Session = Depends(get_db),
) -> list[HostingRelationshipResponse]:
    return HostingService(db).list_hosting_relationships(
        host_component_id=host_component_id,
        hosted_component_id=hosted_component_id,
        status_filter=status_filter,
    )


@router.post(
    "/hosting/relationships",
    response_model=HostingRelationshipResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a Host -> Hosted Component relationship with full-graph cycle validation",
)
def create_hosting_relationship(
    payload: HostingRelationshipCreateRequest,
    db: Session = Depends(get_db),
) -> HostingRelationshipResponse:
    return HostingService(db).create_hosting_relationship(payload)


@router.patch(
    "/hosting/relationships/{relationship_id}",
    response_model=HostingRelationshipResponse,
    summary="Update a hosting relationship",
)
def update_hosting_relationship(
    relationship_id: str,
    payload: HostingRelationshipUpdateRequest,
    db: Session = Depends(get_db),
) -> HostingRelationshipResponse:
    return HostingService(db).update_hosting_relationship(relationship_id, payload)


@router.post(
    "/hosting/relationships/{relationship_id}/archive",
    response_model=HostingRelationshipResponse,
    summary="Archive a hosting relationship",
)
def archive_hosting_relationship(
    relationship_id: str,
    db: Session = Depends(get_db),
) -> HostingRelationshipResponse:
    return HostingService(db).archive_hosting_relationship(relationship_id)


@router.get(
    "/hosting/components/{component_id}/hierarchy",
    response_model=ComponentHostingSummaryResponse,
    summary="Get hosting hierarchy and shared infrastructure status (environment-isolated)",
)
def get_component_hosting_hierarchy(
    component_id: str,
    environment: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> ComponentHostingSummaryResponse:
    return HostingService(db).get_component_hosting_summary(
        component_id, environment=environment
    )
