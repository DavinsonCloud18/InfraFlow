from __future__ import annotations

from datetime import datetime
from typing import Sequence

from sqlalchemy import Select, asc, desc, func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.models.component import InfrastructureComponent
from app.models.connection import Connection
from app.models.network_test import NetworkTest
from app.schemas.network_test import NetworkTestSortBy, SortOrder


class NetworkTestRepository:
    """SQLite persistence and query repository for immutable NetworkTest records."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def _base_load_options(self) -> list:
        return [
            joinedload(NetworkTest.execution_component),
            joinedload(NetworkTest.target_component),
            joinedload(NetworkTest.connection).joinedload(Connection.source_component),
            joinedload(NetworkTest.connection).joinedload(Connection.destination_component),
            joinedload(NetworkTest.connection_port),
        ]

    def create(self, record: NetworkTest) -> NetworkTest:
        self._session.add(record)
        self._session.flush()
        return record

    def get_by_id(self, test_id: str) -> NetworkTest | None:
        stmt = (
            select(NetworkTest)
            .options(*self._base_load_options())
            .where(NetworkTest.id == test_id)
        )
        return self._session.scalars(stmt).unique().first()

    def list_paginated(
        self,
        *,
        environment: str | None = None,
        component_id: str | None = None,
        connection_id: str | None = None,
        test_type: str | None = None,
        execution_method: str | None = None,
        result: str | None = None,
        applicability: str | None = None,
        date_from: datetime | None = None,
        date_to: datetime | None = None,
        search: str | None = None,
        sort_by: NetworkTestSortBy = "tested_at",
        sort_order: SortOrder = "desc",
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[NetworkTest], int]:
        stmt: Select[tuple[NetworkTest]] = select(NetworkTest)

        if environment:
            target_env_subq = select(InfrastructureComponent.id).where(
                InfrastructureComponent.environment == environment
            )
            conn_env_subq = (
                select(Connection.id)
                .join(
                    InfrastructureComponent,
                    Connection.source_component_id == InfrastructureComponent.id,
                )
                .where(InfrastructureComponent.environment == environment)
            )
            stmt = stmt.where(
                or_(
                    NetworkTest.target_component_id.in_(target_env_subq),
                    NetworkTest.execution_component_id.in_(target_env_subq),
                    NetworkTest.connection_id.in_(conn_env_subq),
                )
            )

        if component_id:
            conn_with_comp = select(Connection.id).where(
                or_(
                    Connection.source_component_id == component_id,
                    Connection.destination_component_id == component_id,
                )
            )
            stmt = stmt.where(
                or_(
                    NetworkTest.target_component_id == component_id,
                    NetworkTest.execution_component_id == component_id,
                    NetworkTest.connection_id.in_(conn_with_comp),
                )
            )

        if connection_id:
            stmt = stmt.where(NetworkTest.connection_id == connection_id)

        if test_type:
            stmt = stmt.where(NetworkTest.test_type == test_type)

        if execution_method:
            stmt = stmt.where(NetworkTest.execution_method == execution_method)

        if result:
            stmt = stmt.where(NetworkTest.result == result)

        if applicability:
            stmt = stmt.where(NetworkTest.applicability == applicability)

        if date_from:
            stmt = stmt.where(NetworkTest.tested_at >= date_from)

        if date_to:
            stmt = stmt.where(NetworkTest.tested_at <= date_to)

        if search and search.strip():
            pattern = f"%{search.strip()}%"
            stmt = stmt.where(
                or_(
                    NetworkTest.destination_ip.ilike(pattern),
                    NetworkTest.execution_origin.ilike(pattern),
                    NetworkTest.notes.ilike(pattern),
                    NetworkTest.error_message.ilike(pattern),
                )
            )

        total_stmt = select(func.count()).select_from(stmt.subquery())
        total = int(self._session.scalar(total_stmt) or 0)

        sort_column_map = {
            "tested_at": NetworkTest.tested_at,
            "created_at": NetworkTest.created_at,
            "result": NetworkTest.result,
            "test_type": NetworkTest.test_type,
            "execution_method": NetworkTest.execution_method,
        }
        sort_col = sort_column_map.get(sort_by, NetworkTest.tested_at)
        order_fn = asc if sort_order == "asc" else desc

        items_stmt = (
            stmt.options(*self._base_load_options())
            .order_by(order_fn(sort_col), desc(NetworkTest.created_at), desc(NetworkTest.id))
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        items = list(self._session.scalars(items_stmt).unique().all())
        return items, total

    def list_for_connections(self, connection_ids: Sequence[str]) -> list[NetworkTest]:
        if not connection_ids:
            return []
        stmt = (
            select(NetworkTest)
            .options(*self._base_load_options())
            .where(NetworkTest.connection_id.in_(list(connection_ids)))
            .order_by(desc(NetworkTest.tested_at), desc(NetworkTest.created_at), desc(NetworkTest.id))
        )
        return list(self._session.scalars(stmt).unique().all())

    def list_for_component_summary(self, component_id: str) -> list[NetworkTest]:
        """Return tests targeting this component (for ICMP availability and recent TCP observations)."""
        conn_targeting_comp = select(Connection.id).where(
            Connection.destination_component_id == component_id
        )
        stmt = (
            select(NetworkTest)
            .options(*self._base_load_options())
            .where(
                or_(
                    NetworkTest.target_component_id == component_id,
                    NetworkTest.connection_id.in_(conn_targeting_comp),
                )
            )
            .order_by(desc(NetworkTest.tested_at), desc(NetworkTest.created_at), desc(NetworkTest.id))
        )
        return list(self._session.scalars(stmt).unique().all())

    def count_by_result(self) -> dict[str, int]:
        stmt = select(NetworkTest.result, func.count(NetworkTest.id)).group_by(NetworkTest.result)
        rows = self._session.execute(stmt).all()
        return {str(res): int(cnt) for res, cnt in rows}

    def list_active_connection_ids(self) -> list[str]:
        stmt = select(Connection.id).where(Connection.status == "active")
        return list(self._session.scalars(stmt).all())

    def list_directly_tested_active_connection_ids(self) -> set[str]:
        stmt = (
            select(NetworkTest.connection_id)
            .join(Connection, NetworkTest.connection_id == Connection.id)
            .where(
                Connection.status == "active",
                NetworkTest.applicability == "direct",
                NetworkTest.result != "cancelled",
            )
            .distinct()
        )
        return {cid for cid in self._session.scalars(stmt).all() if cid is not None}
