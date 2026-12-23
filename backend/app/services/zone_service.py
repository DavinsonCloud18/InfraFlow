from __future__ import annotations

import math
from uuid import uuid4

from fastapi import status
from sqlalchemy.orm import Session

from app.core.exceptions import InfraFlowError
from app.models.zone import Zone, utc_now
from app.repositories.zone_repository import ZoneRepository
from app.schemas.component import ComponentSummaryResponse
from app.schemas.zone import (
    PaginatedZonesResponse,
    SortOrder,
    ZoneCreateRequest,
    ZoneDetailResponse,
    ZoneLinkSummary,
    ZoneSortBy,
    ZoneSummaryResponse,
    ZoneUpdateRequest,
)
from app.services.component_service import _to_summary_response as component_to_summary


def build_zone_link_summary(zone: Zone) -> ZoneLinkSummary:
    return ZoneLinkSummary(
        id=zone.id,
        name=zone.name,
        zone_type=zone.zone_type,  # type: ignore[arg-type]
        environment=zone.environment,  # type: ignore[arg-type]
        description=zone.description,
        color=zone.color,
        status=zone.status,  # type: ignore[arg-type]
        component_count=len(zone.components),
    )


def _to_summary(zone: Zone) -> ZoneSummaryResponse:
    unique_diagrams = {dz.diagram_id for dz in zone.diagram_zones}
    return ZoneSummaryResponse(
        id=zone.id,
        name=zone.name,
        zone_type=zone.zone_type,  # type: ignore[arg-type]
        environment=zone.environment,  # type: ignore[arg-type]
        description=zone.description,
        color=zone.color,
        status=zone.status,  # type: ignore[arg-type]
        component_count=len(zone.components),
        diagram_count=len(unique_diagrams),
        created_at=zone.created_at,
        updated_at=zone.updated_at,
        archived_at=zone.archived_at,
    )


def _to_detail(zone: Zone) -> ZoneDetailResponse:
    summary = _to_summary(zone)
    sorted_components = sorted(zone.components, key=lambda c: (c.name.lower(), c.id))
    return ZoneDetailResponse(
        **summary.model_dump(),
        components=[component_to_summary(c) for c in sorted_components],
    )


class ZoneService:
    """Authoritative business logic for logical infrastructure Zones."""

    def __init__(self, session: Session) -> None:
        self._session = session
        self._repo = ZoneRepository(session)

    def list_zones(
        self,
        *,
        search: str | None = None,
        zone_type: str | None = None,
        environment: str | None = None,
        status_filter: str | None = "active",
        sort_by: ZoneSortBy = "name",
        sort_order: SortOrder = "asc",
        page: int = 1,
        page_size: int = 20,
    ) -> PaginatedZonesResponse:
        items, total = self._repo.list_paginated(
            search=search,
            zone_type=zone_type,
            environment=environment,
            status=status_filter,
            sort_by=sort_by,
            sort_order=sort_order,
            page=page,
            page_size=page_size,
        )
        total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1
        return PaginatedZonesResponse(
            items=[_to_summary(z) for z in items],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    def create_zone(self, payload: ZoneCreateRequest) -> ZoneDetailResponse:
        if self._repo.has_duplicate_name(payload.environment, payload.name):
            raise InfraFlowError(
                f"A zone named '{payload.name}' already exists in the '{payload.environment}' environment.",
                code="DUPLICATE_ZONE_NAME",
                status_code=status.HTTP_409_CONFLICT,
            )

        now = utc_now()
        zone = Zone(
            id=f"zone_{uuid4().hex[:16]}",
            name=payload.name,
            zone_type=payload.zone_type,
            environment=payload.environment,
            description=payload.description,
            color=payload.color,
            status="active",
            created_at=now,
            updated_at=now,
            archived_at=None,
        )
        self._repo.add(zone)
        try:
            self._session.commit()
        except Exception:
            self._session.rollback()
            raise

        loaded = self._repo.get_by_id_with_details(zone.id)
        if loaded is None:
            raise InfraFlowError(
                "Created zone could not be reloaded.",
                code="DATABASE_ERROR",
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        return _to_detail(loaded)

    def get_zone(self, zone_id: str) -> ZoneDetailResponse:
        zone = self._repo.get_by_id_with_details(zone_id)
        if zone is None:
            raise InfraFlowError(
                "Zone not found.",
                code="ZONE_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        return _to_detail(zone)

    def get_zone_components(self, zone_id: str) -> list[ComponentSummaryResponse]:
        zone = self._repo.get_by_id_with_details(zone_id)
        if zone is None:
            raise InfraFlowError(
                "Zone not found.",
                code="ZONE_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        sorted_components = sorted(zone.components, key=lambda c: (c.name.lower(), c.id))
        return [component_to_summary(c) for c in sorted_components]

    def update_zone(self, zone_id: str, payload: ZoneUpdateRequest) -> ZoneDetailResponse:
        zone = self._repo.get_by_id_with_details(zone_id)
        if zone is None:
            raise InfraFlowError(
                "Zone not found.",
                code="ZONE_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        if self._repo.has_duplicate_name(
            payload.environment, payload.name, exclude_zone_id=zone_id
        ):
            raise InfraFlowError(
                f"A zone named '{payload.name}' already exists in the '{payload.environment}' environment.",
                code="DUPLICATE_ZONE_NAME",
                status_code=status.HTTP_409_CONFLICT,
            )

        if payload.environment != zone.environment and zone.components:
            raise InfraFlowError(
                "Cannot change a zone's environment while components are assigned to it. "
                "Reassign or unassign components first.",
                code="ZONE_ENVIRONMENT_CONFLICT",
                status_code=status.HTTP_409_CONFLICT,
            )

        zone.name = payload.name
        zone.zone_type = payload.zone_type
        zone.environment = payload.environment
        zone.description = payload.description
        zone.color = payload.color
        zone.updated_at = utc_now()

        try:
            self._session.commit()
        except Exception:
            self._session.rollback()
            raise

        refreshed = self._repo.get_by_id_with_details(zone_id)
        return _to_detail(refreshed or zone)

    def archive_zone(self, zone_id: str) -> ZoneDetailResponse:
        zone = self._repo.get_by_id_with_details(zone_id)
        if zone is None:
            raise InfraFlowError(
                "Zone not found.",
                code="ZONE_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        if zone.status != "archived":
            now = utc_now()
            zone.status = "archived"
            zone.archived_at = now
            zone.updated_at = now
            self._session.commit()

        refreshed = self._repo.get_by_id_with_details(zone_id)
        return _to_detail(refreshed or zone)

    def restore_zone(self, zone_id: str) -> ZoneDetailResponse:
        zone = self._repo.get_by_id_with_details(zone_id)
        if zone is None:
            raise InfraFlowError(
                "Zone not found.",
                code="ZONE_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        if zone.status != "active":
            now = utc_now()
            zone.status = "active"
            zone.archived_at = None
            zone.updated_at = now
            self._session.commit()

        refreshed = self._repo.get_by_id_with_details(zone_id)
        return _to_detail(refreshed or zone)

    def delete_archived_zone(self, zone_id: str) -> None:
        """Permanently delete an archived zone after unassigning components and diagram containers."""
        from sqlalchemy import delete, update

        from app.models.component import InfrastructureComponent
        from app.models.diagram import DiagramZone
        from app.models.hosting import ComponentEnvironmentAssignment

        zone = self._repo.get_by_id_with_details(zone_id)
        if zone is None:
            raise InfraFlowError(
                "Zone not found.",
                code="ZONE_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        if zone.status != "archived":
            raise InfraFlowError(
                "Only archived zones can be permanently deleted. Archive the zone first.",
                code="MUST_BE_ARCHIVED_BEFORE_DELETE",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        try:
            self._session.execute(
                update(InfrastructureComponent)
                .where(InfrastructureComponent.zone_id == zone_id)
                .values(zone_id=None)
            )
            self._session.execute(
                update(ComponentEnvironmentAssignment)
                .where(ComponentEnvironmentAssignment.zone_id == zone_id)
                .values(zone_id=None)
            )
            self._session.execute(delete(DiagramZone).where(DiagramZone.zone_id == zone_id))
            self._session.delete(zone)
            self._session.commit()
        except Exception:
            self._session.rollback()
            raise
