from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.dependencies import get_db
from app.schemas.component import (
    ComponentCreateRequest,
    ComponentDetailResponse,
    ComponentSortBy,
    ComponentStatus,
    ComponentType,
    ComponentUpdateRequest,
    EnvironmentType,
    IPAddressCreateInput,
    IPAddressResponse,
    IPAddressUpdateInput,
    IPConflictCheckRequest,
    IPConflictCheckResponse,
    PaginatedComponentsResponse,
    SmartAddComponentsRequest,
    SmartAddComponentsResponse,
    SortOrder,
)
from app.schemas.network_test import ComponentTestingHistoryResponse
from app.services.component_service import ComponentService
from app.services.network_test_service import NetworkTestService

router = APIRouter(prefix="/components", tags=["components"])


@router.get(
    "",
    response_model=PaginatedComponentsResponse,
    summary="Search, filter, sort, and paginate infrastructure components",
)
def list_components(
    search: str | None = Query(default=None, max_length=200),
    type: ComponentType | None = Query(default=None),
    environment: EnvironmentType | None = Query(default=None),
    status_filter: ComponentStatus | str = Query(default="active", alias="status"),
    sort_by: ComponentSortBy = Query(default="name"),
    sort_order: SortOrder = Query(default="asc"),
    page: int = Query(default=1, ge=1, le=10000),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
) -> PaginatedComponentsResponse:
    allowed_status = status_filter if status_filter in ("active", "archived", "all") else "active"
    return ComponentService(db).list_components(
        search=search,
        component_type=type,
        environment=environment,
        status_filter=allowed_status,
        sort_by=sort_by,
        sort_order=sort_order,
        page=page,
        page_size=page_size,
    )


@router.post(
    "",
    response_model=ComponentDetailResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new infrastructure component",
)
def create_component(
    payload: ComponentCreateRequest,
    db: Session = Depends(get_db),
) -> ComponentDetailResponse:
    return ComponentService(db).create_component(payload)


@router.post(
    "/smart-add",
    response_model=SmartAddComponentsResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Atomically register multiple similar components with distinct names and IPs",
)
def smart_add_components(
    payload: SmartAddComponentsRequest,
    db: Session = Depends(get_db),
) -> SmartAddComponentsResponse:
    return ComponentService(db).smart_add_components(payload)


@router.post(
    "/check-ip-conflicts",
    response_model=IPConflictCheckResponse,
    summary="Check whether IP addresses are already used by active components in the same environment",
)
def check_ip_conflicts(
    payload: IPConflictCheckRequest,
    db: Session = Depends(get_db),
) -> IPConflictCheckResponse:
    return ComponentService(db).check_ip_conflicts(payload)


@router.get(
    "/{component_id}",
    response_model=ComponentDetailResponse,
    summary="Get full infrastructure component details including IPs and linked diagrams",
)
def get_component(
    component_id: str,
    db: Session = Depends(get_db),
) -> ComponentDetailResponse:
    return ComponentService(db).get_component(component_id)


@router.patch(
    "/{component_id}",
    response_model=ComponentDetailResponse,
    summary="Update infrastructure component metadata and specifications",
)
def update_component(
    component_id: str,
    payload: ComponentUpdateRequest,
    db: Session = Depends(get_db),
) -> ComponentDetailResponse:
    return ComponentService(db).update_component(component_id, payload)


@router.post(
    "/{component_id}/archive",
    response_model=ComponentDetailResponse,
    summary="Archive an infrastructure component without destroying diagram references",
)
def archive_component(
    component_id: str,
    db: Session = Depends(get_db),
) -> ComponentDetailResponse:
    return ComponentService(db).archive_component(component_id)


@router.post(
    "/{component_id}/restore",
    response_model=ComponentDetailResponse,
    summary="Restore an archived infrastructure component back to active status",
)
def restore_component(
    component_id: str,
    db: Session = Depends(get_db),
) -> ComponentDetailResponse:
    return ComponentService(db).restore_component(component_id)


@router.delete(
    "/{component_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Permanently delete an archived infrastructure component",
)
def delete_archived_component(
    component_id: str,
    db: Session = Depends(get_db),
) -> Response:
    ComponentService(db).delete_archived_component(component_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{component_id}/ip-addresses",
    response_model=IPAddressResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add an IPv4 or IPv6 address to an infrastructure component",
)
def add_component_ip(
    component_id: str,
    payload: IPAddressCreateInput,
    db: Session = Depends(get_db),
) -> IPAddressResponse:
    return ComponentService(db).add_ip_address(component_id, payload)


@router.patch(
    "/{component_id}/ip-addresses/{ip_id}",
    response_model=IPAddressResponse,
    summary="Update a component IP address, label, or primary flag",
)
def update_component_ip(
    component_id: str,
    ip_id: str,
    payload: IPAddressUpdateInput,
    db: Session = Depends(get_db),
) -> IPAddressResponse:
    return ComponentService(db).update_ip_address(component_id, ip_id, payload)


@router.delete(
    "/{component_id}/ip-addresses/{ip_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Remove an IP address record from a component",
)
def delete_component_ip(
    component_id: str,
    ip_id: str,
    db: Session = Depends(get_db),
) -> Response:
    ComponentService(db).delete_ip_address(component_id, ip_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/{component_id}/network-tests",
    response_model=ComponentTestingHistoryResponse,
    summary="Get server availability observations and network test history for a component",
)
def list_component_network_tests(
    component_id: str,
    page: int = Query(default=1, ge=1, le=10000),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
) -> ComponentTestingHistoryResponse:
    return NetworkTestService(db).list_component_tests(
        component_id,
        page=page,
        page_size=page_size,
    )
