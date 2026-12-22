from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.dependencies import get_db
from app.schemas.component import ComponentStatus, EnvironmentType
from app.schemas.connection import (
    ConnectionCreateRequest,
    ConnectionDetailResponse,
    ConnectionProtocol,
    ConnectionSortBy,
    ConnectionUpdateRequest,
    PaginatedConnectionsResponse,
    SortOrder,
)
from app.schemas.network_test import (
    ConnectionTestingSummaryResponse,
    PaginatedNetworkTestsResponse,
)
from app.services.connection_service import ConnectionService
from app.services.network_test_service import NetworkTestService

router = APIRouter(prefix="/connections", tags=["connections"])


@router.get(
    "",
    response_model=PaginatedConnectionsResponse,
    summary="List documented directional connections",
)
def list_connections(
    search: str | None = Query(default=None, max_length=200),
    environment: EnvironmentType | None = Query(default=None),
    source_component_id: str | None = Query(default=None, max_length=64),
    destination_component_id: str | None = Query(default=None, max_length=64),
    protocol: ConnectionProtocol | None = Query(default=None),
    port: int | None = Query(default=None, ge=1, le=65535),
    status_filter: ComponentStatus | str = Query(default="active", alias="status"),
    sort_by: ConnectionSortBy = Query(default="updated_at"),
    sort_order: SortOrder = Query(default="desc"),
    page: int = Query(default=1, ge=1, le=10000),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
) -> PaginatedConnectionsResponse:
    allowed_status = status_filter if status_filter in ("active", "archived", "all") else "active"
    return ConnectionService(db).list_connections(
        search=search,
        environment=environment,
        source_component_id=source_component_id,
        destination_component_id=destination_component_id,
        protocol=protocol,
        port=port,
        status_filter=allowed_status,
        sort_by=sort_by,
        sort_order=sort_order,
        page=page,
        page_size=page_size,
    )


@router.post(
    "",
    response_model=ConnectionDetailResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a documented directional connection with protocol/port definitions",
)
def create_connection(
    payload: ConnectionCreateRequest,
    db: Session = Depends(get_db),
) -> ConnectionDetailResponse:
    return ConnectionService(db).create_connection(payload)


@router.get(
    "/testing-summaries",
    response_model=dict[str, ConnectionTestingSummaryResponse],
    summary="Get derived testing summaries for multiple connections in a single request",
)
def get_connections_testing_summaries(
    ids: str = Query(default="", max_length=4000, description="Comma-separated connection IDs"),
    db: Session = Depends(get_db),
) -> dict[str, ConnectionTestingSummaryResponse]:
    connection_ids = [part.strip() for part in ids.split(",") if part.strip()]
    return NetworkTestService(db).get_connections_testing_summaries(connection_ids)


@router.get(
    "/{connection_id}",
    response_model=ConnectionDetailResponse,
    summary="Get full connection details including endpoints and ports",
)
def get_connection(
    connection_id: str,
    db: Session = Depends(get_db),
) -> ConnectionDetailResponse:
    return ConnectionService(db).get_connection(connection_id)


@router.put(
    "/{connection_id}",
    response_model=ConnectionDetailResponse,
    summary="Update a connection and its protocol/port definitions atomically",
)
def update_connection(
    connection_id: str,
    payload: ConnectionUpdateRequest,
    db: Session = Depends(get_db),
) -> ConnectionDetailResponse:
    return ConnectionService(db).update_connection(connection_id, payload)


@router.post(
    "/{connection_id}/archive",
    response_model=ConnectionDetailResponse,
    summary="Archive a connection while preserving ports and diagram references",
)
def archive_connection(
    connection_id: str,
    db: Session = Depends(get_db),
) -> ConnectionDetailResponse:
    return ConnectionService(db).archive_connection(connection_id)


@router.post(
    "/{connection_id}/restore",
    response_model=ConnectionDetailResponse,
    summary="Restore an archived connection back to active status",
)
def restore_connection(
    connection_id: str,
    db: Session = Depends(get_db),
) -> ConnectionDetailResponse:
    return ConnectionService(db).restore_connection(connection_id)


@router.delete(
    "/{connection_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Permanently delete an archived connection",
)
def delete_archived_connection(
    connection_id: str,
    db: Session = Depends(get_db),
) -> Response:
    ConnectionService(db).delete_archived_connection(connection_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/{connection_id}/network-tests",
    response_model=PaginatedNetworkTestsResponse,
    summary="List network test history associated with a connection",
)
def list_connection_network_tests(
    connection_id: str,
    page: int = Query(default=1, ge=1, le=10000),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
) -> PaginatedNetworkTestsResponse:
    return NetworkTestService(db).list_connection_tests(
        connection_id,
        page=page,
        page_size=page_size,
    )


@router.get(
    "/{connection_id}/testing-summary",
    response_model=ConnectionTestingSummaryResponse,
    summary="Get derived per-port and overall testing summary for a connection",
)
def get_connection_testing_summary(
    connection_id: str,
    db: Session = Depends(get_db),
) -> ConnectionTestingSummaryResponse:
    return NetworkTestService(db).get_connection_testing_summary(connection_id)
