from __future__ import annotations

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.dependencies import get_db
from app.schemas.discovery import (
    DiscoveryBulkImportRequest,
    DiscoveryBulkImportResponse,
    DiscoveryHostImportRequest,
    DiscoveryHostResponse,
    DiscoveryImportRecordResponse,
    DiscoveryOverviewResponse,
    DiscoveryPortResultResponse,
    DiscoveryScopeValidationResponse,
    DiscoverySessionCreateRequest,
    DiscoverySessionResponse,
    DiscoverySessionStartRequest,
    DiscoverySessionUpdateRequest,
    PaginatedDiscoveryHostsResponse,
    PaginatedDiscoverySessionsResponse,
    SortOrder,
)
from app.services.discovery_service import DiscoveryService

router = APIRouter(prefix="/discovery", tags=["discovery"])


@router.get(
    "/overview",
    response_model=DiscoveryOverviewResponse,
    summary="Get discovery summary metrics and configured safety limits",
)
def get_discovery_overview(db: Session = Depends(get_db)) -> DiscoveryOverviewResponse:
    return DiscoveryService(db).get_overview()


@router.post(
    "/sessions",
    response_model=DiscoverySessionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new draft on-demand discovery session after validating target scope",
)
def create_discovery_session(
    payload: DiscoverySessionCreateRequest,
    db: Session = Depends(get_db),
) -> DiscoverySessionResponse:
    return DiscoveryService(db).create_session(payload)


@router.get(
    "/sessions",
    response_model=PaginatedDiscoverySessionsResponse,
    summary="List historical and active discovery sessions",
)
def list_discovery_sessions(
    status_filter: str | None = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1, le=10000),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
) -> PaginatedDiscoverySessionsResponse:
    return DiscoveryService(db).list_sessions(
        status_filter=status_filter,
        page=page,
        page_size=page_size,
    )


@router.get(
    "/sessions/{session_id}",
    response_model=DiscoverySessionResponse,
    summary="Get full details and progress for a discovery session",
)
def get_discovery_session(
    session_id: str,
    db: Session = Depends(get_db),
) -> DiscoverySessionResponse:
    return DiscoveryService(db).get_session(session_id)


@router.patch(
    "/sessions/{session_id}",
    response_model=DiscoverySessionResponse,
    summary="Update a draft discovery session before execution",
)
def update_discovery_session(
    session_id: str,
    payload: DiscoverySessionUpdateRequest,
    db: Session = Depends(get_db),
) -> DiscoverySessionResponse:
    return DiscoveryService(db).update_session(session_id, payload)


@router.post(
    "/sessions/{session_id}/validate",
    response_model=DiscoveryScopeValidationResponse,
    summary="Validate target scope and estimate maximum discovery probes",
)
def validate_discovery_session(
    session_id: str,
    db: Session = Depends(get_db),
) -> DiscoveryScopeValidationResponse:
    return DiscoveryService(db).validate_session(session_id)


@router.post(
    "/sessions/{session_id}/start",
    response_model=DiscoverySessionResponse,
    summary="Start a validated discovery session after explicit user authorization confirmation",
)
def start_discovery_session(
    session_id: str,
    payload: DiscoverySessionStartRequest,
    db: Session = Depends(get_db),
) -> DiscoverySessionResponse:
    return DiscoveryService(db).start_session(session_id, payload)


@router.post(
    "/sessions/{session_id}/cancel",
    response_model=DiscoverySessionResponse,
    summary="Cancel a running discovery session safely",
)
def cancel_discovery_session(
    session_id: str,
    db: Session = Depends(get_db),
) -> DiscoverySessionResponse:
    return DiscoveryService(db).cancel_session(session_id)


@router.get(
    "/sessions/{session_id}/hosts",
    response_model=PaginatedDiscoveryHostsResponse,
    summary="List discovered hosts, port observations, and inventory matches for a session",
)
def list_discovery_session_hosts(
    session_id: str,
    availability: str | None = Query(default=None),
    import_status: str | None = Query(default=None),
    match_status: str | None = Query(default=None),
    search: str | None = Query(default=None, max_length=200),
    sort_by: str = Query(default="ip_address"),
    sort_order: SortOrder = Query(default="asc"),
    page: int = Query(default=1, ge=1, le=10000),
    page_size: int = Query(default=50, ge=1, le=100),
    db: Session = Depends(get_db),
) -> PaginatedDiscoveryHostsResponse:
    return DiscoveryService(db).list_session_hosts(
        session_id,
        availability=availability,
        import_status=import_status,
        match_status=match_status,
        search=search,
        sort_by=sort_by,
        sort_order=sort_order,
        page=page,
        page_size=page_size,
    )


@router.get(
    "/hosts/{host_id}",
    response_model=DiscoveryHostResponse,
    summary="Get detailed discovery observations and inventory matches for one host",
)
def get_discovery_host(
    host_id: str,
    db: Session = Depends(get_db),
) -> DiscoveryHostResponse:
    return DiscoveryService(db).get_host(host_id)


@router.get(
    "/hosts/{host_id}/port-results",
    response_model=list[DiscoveryPortResultResponse],
    summary="List TCP port discovery observations for one discovered host",
)
def list_discovery_host_port_results(
    host_id: str,
    db: Session = Depends(get_db),
) -> list[DiscoveryPortResultResponse]:
    return DiscoveryService(db).list_host_port_results(host_id)


@router.post(
    "/hosts/bulk-import",
    response_model=DiscoveryBulkImportResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Transactionally import or link multiple reviewed discovered hosts into Inventory",
)
def bulk_import_discovery_hosts(
    payload: DiscoveryBulkImportRequest,
    db: Session = Depends(get_db),
) -> DiscoveryBulkImportResponse:
    return DiscoveryService(db).bulk_import_hosts(payload)


@router.post(
    "/hosts/{host_id}/import",
    response_model=DiscoveryImportRecordResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new Inventory component or link an existing one from a reviewed discovered host",
)
def import_discovery_host(
    host_id: str,
    payload: DiscoveryHostImportRequest,
    db: Session = Depends(get_db),
) -> DiscoveryImportRecordResponse:
    return DiscoveryService(db).import_host(host_id, payload)


@router.post(
    "/hosts/{host_id}/exclude",
    response_model=DiscoveryHostResponse,
    summary="Exclude a discovered host from inventory import",
)
def exclude_discovery_host(
    host_id: str,
    db: Session = Depends(get_db),
) -> DiscoveryHostResponse:
    return DiscoveryService(db).exclude_host(host_id)
