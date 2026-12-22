from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.dependencies import get_db
from app.schemas.component import ComponentStatus, ComponentSummaryResponse, EnvironmentType
from app.schemas.zone import (
    PaginatedZonesResponse,
    SortOrder,
    ZoneCreateRequest,
    ZoneDetailResponse,
    ZoneSortBy,
    ZoneType,
    ZoneUpdateRequest,
)
from app.services.zone_service import ZoneService

router = APIRouter(prefix="/zones", tags=["zones"])


@router.get("", response_model=PaginatedZonesResponse, summary="List infrastructure zones")
def list_zones(
    search: str | None = Query(default=None, max_length=200),
    zone_type: ZoneType | None = Query(default=None),
    environment: EnvironmentType | None = Query(default=None),
    status_filter: ComponentStatus | str = Query(default="active", alias="status"),
    sort_by: ZoneSortBy = Query(default="name"),
    sort_order: SortOrder = Query(default="asc"),
    page: int = Query(default=1, ge=1, le=10000),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
) -> PaginatedZonesResponse:
    allowed_status = status_filter if status_filter in ("active", "archived", "all") else "active"
    return ZoneService(db).list_zones(
        search=search,
        zone_type=zone_type,
        environment=environment,
        status_filter=allowed_status,
        sort_by=sort_by,
        sort_order=sort_order,
        page=page,
        page_size=page_size,
    )


@router.post(
    "",
    response_model=ZoneDetailResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create an infrastructure zone",
)
def create_zone(
    payload: ZoneCreateRequest,
    db: Session = Depends(get_db),
) -> ZoneDetailResponse:
    return ZoneService(db).create_zone(payload)


@router.get("/{zone_id}", response_model=ZoneDetailResponse, summary="Get zone details")
def get_zone(zone_id: str, db: Session = Depends(get_db)) -> ZoneDetailResponse:
    return ZoneService(db).get_zone(zone_id)


@router.put("/{zone_id}", response_model=ZoneDetailResponse, summary="Update a zone")
def update_zone(
    zone_id: str,
    payload: ZoneUpdateRequest,
    db: Session = Depends(get_db),
) -> ZoneDetailResponse:
    return ZoneService(db).update_zone(zone_id, payload)


@router.post("/{zone_id}/archive", response_model=ZoneDetailResponse, summary="Archive a zone")
def archive_zone(zone_id: str, db: Session = Depends(get_db)) -> ZoneDetailResponse:
    return ZoneService(db).archive_zone(zone_id)


@router.post("/{zone_id}/restore", response_model=ZoneDetailResponse, summary="Restore a zone")
def restore_zone(zone_id: str, db: Session = Depends(get_db)) -> ZoneDetailResponse:
    return ZoneService(db).restore_zone(zone_id)


@router.delete(
    "/{zone_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Permanently delete an archived zone",
)
def delete_archived_zone(zone_id: str, db: Session = Depends(get_db)) -> Response:
    ZoneService(db).delete_archived_zone(zone_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/{zone_id}/components",
    response_model=list[ComponentSummaryResponse],
    summary="List infrastructure components assigned to this zone",
)
def get_zone_components(
    zone_id: str,
    db: Session = Depends(get_db),
) -> list[ComponentSummaryResponse]:
    return ZoneService(db).get_zone_components(zone_id)
