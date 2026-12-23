from __future__ import annotations

from sqlalchemy import asc, desc, exists, func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.models.component import ComponentIPAddress, InfrastructureComponent
from app.models.diagram import DiagramNode
from app.models.hosting import ComponentEnvironmentAssignment, HostingRelationship


class ComponentRepository:
    """Data access layer for InfrastructureComponent and ComponentIPAddress entities."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def list_paginated(
        self,
        *,
        search: str | None = None,
        component_type: str | None = None,
        environment: str | None = None,
        status: str | None = None,
        sort_by: str = "name",
        sort_order: str = "asc",
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[InfrastructureComponent], int]:
        filters = []

        if component_type:
            filters.append(InfrastructureComponent.component_type == component_type)
        if environment:
            # Phase 9: match components having an ACTIVE assignment for this environment
            env_assigned = exists(
                select(1).where(
                    ComponentEnvironmentAssignment.component_id == InfrastructureComponent.id,
                    ComponentEnvironmentAssignment.environment == environment,
                    ComponentEnvironmentAssignment.status == "active",
                )
            )
            filters.append(env_assigned)
        if status and status != "all":
            filters.append(InfrastructureComponent.status == status)

        if search:
            pattern = f"%{search.strip()}%"
            ip_match = exists(
                select(1).where(
                    ComponentIPAddress.component_id == InfrastructureComponent.id,
                    ComponentIPAddress.address.ilike(pattern),
                )
            )
            filters.append(
                or_(
                    InfrastructureComponent.name.ilike(pattern),
                    InfrastructureComponent.hostname.ilike(pattern),
                    InfrastructureComponent.description.ilike(pattern),
                    ip_match,
                )
            )

        count_stmt = select(func.count(InfrastructureComponent.id))
        for f in filters:
            count_stmt = count_stmt.where(f)
        total = int(self._session.execute(count_stmt).scalar_one())

        sort_column_map = {
            "name": func.lower(InfrastructureComponent.name),
            "component_type": InfrastructureComponent.component_type,
            "environment": InfrastructureComponent.environment,
            "created_at": InfrastructureComponent.created_at,
            "updated_at": InfrastructureComponent.updated_at,
        }
        sort_col = sort_column_map.get(sort_by, func.lower(InfrastructureComponent.name))
        order_expr = desc(sort_col) if sort_order == "desc" else asc(sort_col)

        stmt = (
            select(InfrastructureComponent)
            .options(
                selectinload(InfrastructureComponent.ip_addresses),
                selectinload(InfrastructureComponent.diagram_nodes),
                selectinload(InfrastructureComponent.zone),
                selectinload(InfrastructureComponent.environment_assignments),
                selectinload(InfrastructureComponent.hosted_by_relationships).selectinload(
                    HostingRelationship.host_component
                ),
                selectinload(InfrastructureComponent.hosting_relationships),
            )
            .order_by(order_expr, InfrastructureComponent.id.asc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        for f in filters:
            stmt = stmt.where(f)

        items = list(self._session.execute(stmt).scalars().all())
        return items, total

    def get_by_id(self, component_id: str) -> InfrastructureComponent | None:
        return self._session.get(InfrastructureComponent, component_id)

    def get_by_id_with_details(self, component_id: str) -> InfrastructureComponent | None:
        stmt = (
            select(InfrastructureComponent)
            .where(InfrastructureComponent.id == component_id)
            .options(
                selectinload(InfrastructureComponent.ip_addresses),
                selectinload(InfrastructureComponent.zone),
                selectinload(InfrastructureComponent.environment_assignments),
                selectinload(InfrastructureComponent.hosted_by_relationships).selectinload(
                    HostingRelationship.host_component
                ),
                selectinload(InfrastructureComponent.hosting_relationships),
                selectinload(InfrastructureComponent.diagram_nodes).selectinload(
                    DiagramNode.diagram
                ),
            )
        )
        return self._session.execute(stmt).scalar_one_or_none()

    def get_by_ids(self, component_ids: set[str]) -> dict[str, InfrastructureComponent]:
        if not component_ids:
            return {}
        stmt = select(InfrastructureComponent).where(
            InfrastructureComponent.id.in_(component_ids)
        )
        rows = self._session.execute(stmt).scalars().all()
        return {row.id: row for row in rows}

    def get_ip_by_id(self, component_id: str, ip_id: str) -> ComponentIPAddress | None:
        stmt = select(ComponentIPAddress).where(
            ComponentIPAddress.id == ip_id,
            ComponentIPAddress.component_id == component_id,
        )
        return self._session.execute(stmt).scalar_one_or_none()

    def has_duplicate_ip(
        self,
        component_id: str,
        address: str,
        *,
        environment_assignment_id: str | None = None,
        exclude_ip_id: str | None = None,
    ) -> bool:
        stmt = select(ComponentIPAddress.id).where(
            ComponentIPAddress.component_id == component_id,
            ComponentIPAddress.address == address,
        )
        if environment_assignment_id is not None:
            stmt = stmt.where(
                ComponentIPAddress.environment_assignment_id == environment_assignment_id
            )
        if exclude_ip_id is not None:
            stmt = stmt.where(ComponentIPAddress.id != exclude_ip_id)
        return self._session.execute(stmt).scalar_one_or_none() is not None

    def add_component(self, component: InfrastructureComponent) -> None:
        self._session.add(component)

    def add_ip_address(self, ip_record: ComponentIPAddress) -> None:
        self._session.add(ip_record)

    def delete_ip_address(self, ip_record: ComponentIPAddress) -> None:
        self._session.delete(ip_record)
