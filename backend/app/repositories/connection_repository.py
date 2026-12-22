from __future__ import annotations

from sqlalchemy import asc, desc, exists, func, or_, select
from sqlalchemy.orm import Session, aliased, selectinload

from app.models.component import ComponentIPAddress, InfrastructureComponent
from app.models.connection import Connection, ConnectionPort
from app.models.diagram import DiagramEdge


class ConnectionRepository:
    """Data access layer for directional Connections and ConnectionPorts."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def list_paginated(
        self,
        *,
        search: str | None = None,
        environment: str | None = None,
        source_component_id: str | None = None,
        destination_component_id: str | None = None,
        protocol: str | None = None,
        port: int | None = None,
        status: str | None = None,
        sort_by: str = "updated_at",
        sort_order: str = "desc",
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[Connection], int]:
        src = aliased(InfrastructureComponent)
        dst = aliased(InfrastructureComponent)

        filters = []
        if status and status != "all":
            filters.append(Connection.status == status)
        if source_component_id:
            filters.append(Connection.source_component_id == source_component_id)
        if destination_component_id:
            filters.append(Connection.destination_component_id == destination_component_id)
        if environment:
            filters.append(src.environment == environment)
        if protocol:
            filters.append(
                exists(
                    select(1).where(
                        ConnectionPort.connection_id == Connection.id,
                        ConnectionPort.protocol == protocol,
                    )
                )
            )
        if port is not None:
            filters.append(
                exists(
                    select(1).where(
                        ConnectionPort.connection_id == Connection.id,
                        ConnectionPort.port == port,
                    )
                )
            )
        if search:
            pattern = f"%{search.strip()}%"
            ip_match = exists(
                select(1).where(
                    ComponentIPAddress.address.ilike(pattern),
                    or_(
                        ComponentIPAddress.component_id == Connection.source_component_id,
                        ComponentIPAddress.component_id == Connection.destination_component_id,
                    ),
                )
            )
            filters.append(
                or_(
                    Connection.name.ilike(pattern),
                    Connection.purpose.ilike(pattern),
                    src.name.ilike(pattern),
                    src.hostname.ilike(pattern),
                    dst.name.ilike(pattern),
                    dst.hostname.ilike(pattern),
                    ip_match,
                )
            )

        count_stmt = (
            select(func.count(Connection.id))
            .join(src, Connection.source_component_id == src.id)
            .join(dst, Connection.destination_component_id == dst.id)
        )
        for f in filters:
            count_stmt = count_stmt.where(f)
        total = int(self._session.execute(count_stmt).scalar_one())

        sort_map = {
            "name": func.lower(func.coalesce(Connection.name, src.name)),
            "created_at": Connection.created_at,
            "updated_at": Connection.updated_at,
        }
        sort_col = sort_map.get(sort_by, Connection.updated_at)
        order_expr = desc(sort_col) if sort_order == "desc" else asc(sort_col)

        stmt = (
            select(Connection)
            .join(src, Connection.source_component_id == src.id)
            .join(dst, Connection.destination_component_id == dst.id)
            .options(
                selectinload(Connection.source_component),
                selectinload(Connection.destination_component),
                selectinload(Connection.ports),
                selectinload(Connection.diagram_edges),
            )
            .order_by(order_expr, Connection.id.asc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        for f in filters:
            stmt = stmt.where(f)

        items = list(self._session.execute(stmt).scalars().all())
        return items, total

    def get_by_id(self, connection_id: str) -> Connection | None:
        return self._session.get(Connection, connection_id)

    def get_by_id_with_details(self, connection_id: str) -> Connection | None:
        stmt = (
            select(Connection)
            .where(Connection.id == connection_id)
            .options(
                selectinload(Connection.source_component).selectinload(
                    InfrastructureComponent.ip_addresses
                ),
                selectinload(Connection.source_component).selectinload(
                    InfrastructureComponent.zone
                ),
                selectinload(Connection.destination_component).selectinload(
                    InfrastructureComponent.ip_addresses
                ),
                selectinload(Connection.destination_component).selectinload(
                    InfrastructureComponent.zone
                ),
                selectinload(Connection.ports),
                selectinload(Connection.diagram_edges).selectinload(DiagramEdge.diagram),
            )
        )
        return self._session.execute(stmt).scalar_one_or_none()

    def get_by_ids(self, connection_ids: set[str]) -> dict[str, Connection]:
        if not connection_ids:
            return {}
        stmt = select(Connection).where(Connection.id.in_(connection_ids))
        rows = self._session.execute(stmt).scalars().all()
        return {row.id: row for row in rows}

    def add(self, connection: Connection) -> None:
        self._session.add(connection)
