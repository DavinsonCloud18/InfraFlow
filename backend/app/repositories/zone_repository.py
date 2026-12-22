from __future__ import annotations

from sqlalchemy import asc, desc, func, select
from sqlalchemy.orm import Session, selectinload

from app.models.component import InfrastructureComponent
from app.models.zone import Zone


class ZoneRepository:
    """Data access layer for logical infrastructure Zones."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def list_paginated(
        self,
        *,
        search: str | None = None,
        zone_type: str | None = None,
        environment: str | None = None,
        status: str | None = None,
        sort_by: str = "name",
        sort_order: str = "asc",
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[Zone], int]:
        filters = []
        if zone_type:
            filters.append(Zone.zone_type == zone_type)
        if environment:
            filters.append(Zone.environment == environment)
        if status and status != "all":
            filters.append(Zone.status == status)
        if search:
            pattern = f"%{search.strip()}%"
            filters.append(Zone.name.ilike(pattern))

        count_stmt = select(func.count(Zone.id))
        for f in filters:
            count_stmt = count_stmt.where(f)
        total = int(self._session.execute(count_stmt).scalar_one())

        sort_map = {
            "name": func.lower(Zone.name),
            "zone_type": Zone.zone_type,
            "environment": Zone.environment,
            "created_at": Zone.created_at,
            "updated_at": Zone.updated_at,
        }
        sort_col = sort_map.get(sort_by, func.lower(Zone.name))
        order_expr = desc(sort_col) if sort_order == "desc" else asc(sort_col)

        stmt = (
            select(Zone)
            .options(
                selectinload(Zone.components),
                selectinload(Zone.diagram_zones),
            )
            .order_by(order_expr, Zone.id.asc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        for f in filters:
            stmt = stmt.where(f)

        items = list(self._session.execute(stmt).scalars().all())
        return items, total

    def get_by_id(self, zone_id: str) -> Zone | None:
        return self._session.get(Zone, zone_id)

    def get_by_id_with_details(self, zone_id: str) -> Zone | None:
        stmt = (
            select(Zone)
            .where(Zone.id == zone_id)
            .options(
                selectinload(Zone.components).selectinload(InfrastructureComponent.ip_addresses),
                selectinload(Zone.components).selectinload(InfrastructureComponent.diagram_nodes),
                selectinload(Zone.diagram_zones),
            )
        )
        return self._session.execute(stmt).scalar_one_or_none()

    def get_by_ids(self, zone_ids: set[str]) -> dict[str, Zone]:
        if not zone_ids:
            return {}
        stmt = select(Zone).where(Zone.id.in_(zone_ids))
        rows = self._session.execute(stmt).scalars().all()
        return {row.id: row for row in rows}

    def has_duplicate_name(
        self, environment: str, name: str, *, exclude_zone_id: str | None = None
    ) -> bool:
        stmt = select(Zone.id).where(
            Zone.environment == environment,
            func.lower(Zone.name) == name.strip().lower(),
        )
        if exclude_zone_id is not None:
            stmt = stmt.where(Zone.id != exclude_zone_id)
        return self._session.execute(stmt).scalar_one_or_none() is not None

    def add(self, zone: Zone) -> None:
        self._session.add(zone)
