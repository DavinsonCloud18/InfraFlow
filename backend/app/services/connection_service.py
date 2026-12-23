from __future__ import annotations

import math
from uuid import uuid4

from fastapi import status
from sqlalchemy.orm import Session

from app.core.exceptions import InfraFlowError
from app.models.component import InfrastructureComponent
from app.models.connection import Connection, ConnectionPort, utc_now
from app.models.hosting import ComponentEnvironmentAssignment
from app.repositories.component_repository import ComponentRepository
from app.repositories.connection_repository import ConnectionRepository
from app.schemas.component import IPAddressResponse
from app.schemas.connection import (
    ConnectionCreateRequest,
    ConnectionDetailResponse,
    ConnectionEndpointSummary,
    ConnectionLinkedDiagramRef,
    ConnectionLinkSummary,
    ConnectionPortResponse,
    ConnectionSortBy,
    ConnectionSummaryResponse,
    ConnectionUpdateRequest,
    PaginatedConnectionsResponse,
    SortOrder,
)
from app.services.component_service import get_primary_ip_address


def _sorted_ports(conn: Connection) -> list[ConnectionPortResponse]:
    ordered = sorted(
        conn.ports,
        key=lambda p: (p.protocol, p.port if p.port is not None else -1, p.id),
    )
    return [ConnectionPortResponse.model_validate(p) for p in ordered]


def _requires_attention(conn: Connection) -> bool:
    return (
        conn.source_component.status != "active"
        or conn.destination_component.status != "active"
    )


def build_connection_link_summary(conn: Connection) -> ConnectionLinkSummary:
    return ConnectionLinkSummary(
        id=conn.id,
        name=conn.name,
        source_component_id=conn.source_component_id,
        source_component_name=conn.source_component.name,
        destination_component_id=conn.destination_component_id,
        destination_component_name=conn.destination_component.name,
        purpose=conn.purpose,
        description=conn.description,
        status=conn.status,  # type: ignore[arg-type]
        requires_attention=_requires_attention(conn),
        ports=_sorted_ports(conn),
    )


def _to_endpoint_summary(comp: InfrastructureComponent) -> ConnectionEndpointSummary:
    sorted_ips = sorted(
        comp.ip_addresses,
        key=lambda ip: (not ip.is_primary, ip.created_at, ip.id),
    )
    return ConnectionEndpointSummary(
        id=comp.id,
        name=comp.name,
        component_type=comp.component_type,  # type: ignore[arg-type]
        hostname=comp.hostname,
        environment=comp.environment,  # type: ignore[arg-type]
        status=comp.status,  # type: ignore[arg-type]
        primary_ip=get_primary_ip_address(comp),
        zone_id=comp.zone_id,
        zone_name=comp.zone.name if comp.zone is not None else None,
        ip_addresses=[IPAddressResponse.model_validate(ip) for ip in sorted_ips],
    )


def _to_summary(conn: Connection) -> ConnectionSummaryResponse:
    unique_diagrams = {e.diagram_id for e in conn.diagram_edges}
    return ConnectionSummaryResponse(
        id=conn.id,
        name=conn.name,
        source_component_id=conn.source_component_id,
        source_component_name=conn.source_component.name,
        source_component_status=conn.source_component.status,  # type: ignore[arg-type]
        destination_component_id=conn.destination_component_id,
        destination_component_name=conn.destination_component.name,
        destination_component_status=conn.destination_component.status,  # type: ignore[arg-type]
        environment=conn.environment or conn.source_component.environment,  # type: ignore[arg-type]
        purpose=conn.purpose,
        description=conn.description,
        status=conn.status,  # type: ignore[arg-type]
        requires_attention=_requires_attention(conn),
        ports=_sorted_ports(conn),
        diagram_count=len(unique_diagrams),
        created_at=conn.created_at,
        updated_at=conn.updated_at,
        archived_at=conn.archived_at,
    )


def _to_detail(conn: Connection) -> ConnectionDetailResponse:
    linked_diagrams = [
        ConnectionLinkedDiagramRef(
            diagram_id=edge.diagram_id,
            diagram_name=edge.diagram.name if edge.diagram is not None else edge.diagram_id,
            edge_id=edge.id,
        )
        for edge in sorted(conn.diagram_edges, key=lambda e: (e.created_at, e.id))
    ]
    return ConnectionDetailResponse(
        id=conn.id,
        name=conn.name,
        purpose=conn.purpose,
        description=conn.description,
        environment=conn.environment or conn.source_component.environment,  # type: ignore[arg-type]
        status=conn.status,  # type: ignore[arg-type]
        requires_attention=_requires_attention(conn),
        source_component=_to_endpoint_summary(conn.source_component),
        destination_component=_to_endpoint_summary(conn.destination_component),
        ports=_sorted_ports(conn),
        diagrams=linked_diagrams,
        created_at=conn.created_at,
        updated_at=conn.updated_at,
        archived_at=conn.archived_at,
    )


class ConnectionService:
    """Authoritative business logic for directional Connections and their ConnectionPorts."""

    def __init__(self, session: Session) -> None:
        self._session = session
        self._repo = ConnectionRepository(session)
        self._component_repo = ComponentRepository(session)

    def list_connections(
        self,
        *,
        search: str | None = None,
        environment: str | None = None,
        source_component_id: str | None = None,
        destination_component_id: str | None = None,
        protocol: str | None = None,
        port: int | None = None,
        status_filter: str | None = "active",
        sort_by: ConnectionSortBy = "updated_at",
        sort_order: SortOrder = "desc",
        page: int = 1,
        page_size: int = 20,
    ) -> PaginatedConnectionsResponse:
        items, total = self._repo.list_paginated(
            search=search,
            environment=environment,
            source_component_id=source_component_id,
            destination_component_id=destination_component_id,
            protocol=protocol,
            port=port,
            status=status_filter,
            sort_by=sort_by,
            sort_order=sort_order,
            page=page,
            page_size=page_size,
        )
        total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1
        return PaginatedConnectionsResponse(
            items=[_to_summary(c) for c in items],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    def _resolve_endpoint_assignments(
        self,
        src: InfrastructureComponent,
        dst: InfrastructureComponent,
        *,
        requested_env: str | None = None,
        source_assignment_id: str | None = None,
        destination_assignment_id: str | None = None,
    ) -> tuple[str, str | None, str | None]:
        """Resolve unambiguous active ComponentEnvironmentAssignments in the same environment."""
        from sqlalchemy import select

        src_asgns = list(
            self._session.scalars(
                select(ComponentEnvironmentAssignment).where(
                    ComponentEnvironmentAssignment.component_id == src.id,
                    ComponentEnvironmentAssignment.status == "active",
                )
            )
        )
        dst_asgns = list(
            self._session.scalars(
                select(ComponentEnvironmentAssignment).where(
                    ComponentEnvironmentAssignment.component_id == dst.id,
                    ComponentEnvironmentAssignment.status == "active",
                )
            )
        )

        # If explicit assignment IDs are given, validate them directly
        if source_assignment_id or destination_assignment_id:
            s_match = (
                next((a for a in src_asgns if a.id == source_assignment_id), None)
                if source_assignment_id
                else None
            )
            d_match = (
                next((a for a in dst_asgns if a.id == destination_assignment_id), None)
                if destination_assignment_id
                else None
            )
            if source_assignment_id and s_match is None:
                raise InfraFlowError(
                    "Source environment assignment not found or archived.",
                    code="ASSIGNMENT_NOT_FOUND",
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                )
            if destination_assignment_id and d_match is None:
                raise InfraFlowError(
                    "Destination environment assignment not found or archived.",
                    code="ASSIGNMENT_NOT_FOUND",
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                )
            if s_match and d_match and s_match.environment != d_match.environment:
                raise InfraFlowError(
                    f"Cross-environment connection rejected: source assignment is '{s_match.environment}' "
                    f"while destination assignment is '{d_match.environment}'.",
                    code="ENVIRONMENT_MISMATCH",
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                )
            resolved_env = (
                s_match.environment
                if s_match
                else (d_match.environment if d_match else requested_env or src.environment)
            )
            if requested_env and resolved_env != requested_env:
                raise InfraFlowError(
                    f"Requested environment '{requested_env}' does not match endpoint assignment environment '{resolved_env}'.",
                    code="ENVIRONMENT_MISMATCH",
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                )
            if s_match is None:
                s_match = next((a for a in src_asgns if a.environment == resolved_env), None)
            if d_match is None:
                d_match = next((a for a in dst_asgns if a.environment == resolved_env), None)
            if s_match is None or d_match is None:
                raise InfraFlowError(
                    f"Both components must have active environment assignments in '{resolved_env}'.",
                    code="ENVIRONMENT_MISMATCH",
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                )
            return resolved_env, s_match.id, d_match.id

        # If requested_env is specified, match active assignments in that exact environment
        if requested_env:
            s_match = next((a for a in src_asgns if a.environment == requested_env), None)
            d_match = next((a for a in dst_asgns if a.environment == requested_env), None)
            if s_match is None or d_match is None:
                raise InfraFlowError(
                    f"Both '{src.name}' and '{dst.name}' must have active assignments in '{requested_env}'.",
                    code="ENVIRONMENT_MISMATCH",
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                )
            return requested_env, s_match.id, d_match.id

        # Otherwise infer shared active environment(s)
        src_by_env = {a.environment: a for a in src_asgns}
        dst_by_env = {a.environment: a for a in dst_asgns}
        common_envs = sorted(set(src_by_env.keys()) & set(dst_by_env.keys()))
        if len(common_envs) == 1:
            env = common_envs[0]
            return env, src_by_env[env].id, dst_by_env[env].id
        if len(common_envs) > 1:
            raise InfraFlowError(
                f"Components '{src.name}' and '{dst.name}' share multiple active environments "
                f"({', '.join(common_envs)}). Specify 'environment' or assignment IDs explicitly.",
                code="AMBIGUOUS_ENVIRONMENT_ASSIGNMENT",
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            )
        raise InfraFlowError(
            f"Source ('{src.name}') and destination ('{dst.name}') do not share an active environment.",
            code="ENVIRONMENT_MISMATCH",
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        )

    def _validate_endpoints(
        self,
        source_id: str,
        dest_id: str,
        *,
        allow_existing_archived_pair: tuple[str, str] | None = None,
        requested_env: str | None = None,
        source_assignment_id: str | None = None,
        destination_assignment_id: str | None = None,
    ) -> tuple[InfrastructureComponent, InfrastructureComponent, str, str | None, str | None]:
        if source_id == dest_id:
            raise InfraFlowError(
                "Source and destination components cannot be the same.",
                code="SELF_CONNECTION_NOT_ALLOWED",
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            )

        src = self._component_repo.get_by_id(source_id)
        if src is None:
            raise InfraFlowError(
                "Source infrastructure component does not exist.",
                code="COMPONENT_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        dst = self._component_repo.get_by_id(dest_id)
        if dst is None:
            raise InfraFlowError(
                "Destination infrastructure component does not exist.",
                code="COMPONENT_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        prev_src_id = allow_existing_archived_pair[0] if allow_existing_archived_pair else None
        prev_dst_id = allow_existing_archived_pair[1] if allow_existing_archived_pair else None

        if src.status != "active" and src.id != prev_src_id:
            raise InfraFlowError(
                f"Archived component '{src.name}' cannot be used as source for a new connection.",
                code="ARCHIVED_COMPONENT_NOT_ALLOWED",
                status_code=status.HTTP_409_CONFLICT,
            )
        if dst.status != "active" and dst.id != prev_dst_id:
            raise InfraFlowError(
                f"Archived component '{dst.name}' cannot be used as destination for a new connection.",
                code="ARCHIVED_COMPONENT_NOT_ALLOWED",
                status_code=status.HTTP_409_CONFLICT,
            )

        resolved_env, resolved_src_asgn, resolved_dst_asgn = self._resolve_endpoint_assignments(
            src,
            dst,
            requested_env=requested_env,
            source_assignment_id=source_assignment_id,
            destination_assignment_id=destination_assignment_id,
        )
        return src, dst, resolved_env, resolved_src_asgn, resolved_dst_asgn

    def _validate_no_duplicate_active_connection(
        self,
        source_id: str,
        dest_id: str,
        *,
        environment: str | None = None,
        source_name: str | None = None,
        dest_name: str | None = None,
        exclude_connection_id: str | None = None,
    ) -> None:
        from sqlalchemy import select

        stmt = select(Connection).where(
            Connection.source_component_id == source_id,
            Connection.destination_component_id == dest_id,
            Connection.status == "active",
        )
        if environment is not None:
            stmt = stmt.where(Connection.environment == environment)
        if exclude_connection_id is not None:
            stmt = stmt.where(Connection.id != exclude_connection_id)

        existing = self._session.scalars(stmt).first()
        if existing is not None:
            src_label = source_name or source_id
            dst_label = dest_name or dest_id
            raise InfraFlowError(
                f"An active connection from '{src_label}' to '{dst_label}' already exists in '{existing.environment}'. "
                "Edit the existing connection to add more ports instead of creating a duplicate.",
                code="DUPLICATE_CONNECTION",
                status_code=status.HTTP_409_CONFLICT,
            )

    def create_connection_in_session(self, payload: ConnectionCreateRequest) -> Connection:
        src, dst, resolved_env, src_asgn_id, dst_asgn_id = self._validate_endpoints(
            payload.source_component_id,
            payload.destination_component_id,
            requested_env=payload.environment,
            source_assignment_id=payload.source_assignment_id,
            destination_assignment_id=payload.destination_assignment_id,
        )
        self._validate_no_duplicate_active_connection(
            payload.source_component_id,
            payload.destination_component_id,
            environment=resolved_env,
            source_name=src.name,
            dest_name=dst.name,
        )
        now = utc_now()
        conn = Connection(
            id=f"conn_{uuid4().hex[:16]}",
            name=payload.name,
            environment=resolved_env,
            source_component_id=payload.source_component_id,
            destination_component_id=payload.destination_component_id,
            source_assignment_id=src_asgn_id,
            destination_assignment_id=dst_asgn_id,
            purpose=payload.purpose,
            description=payload.description,
            status="active",
            created_at=now,
            updated_at=now,
            archived_at=None,
        )
        self._repo.add(conn)
        self._session.flush()

        for port_in in payload.ports:
            conn.ports.append(
                ConnectionPort(
                    id=f"cport_{uuid4().hex[:16]}",
                    connection_id=conn.id,
                    protocol=port_in.protocol,
                    port=port_in.port,
                    description=port_in.description,
                    created_at=now,
                    updated_at=now,
                )
            )
        self._session.flush()
        return conn

    def create_connection(self, payload: ConnectionCreateRequest) -> ConnectionDetailResponse:
        try:
            conn = self.create_connection_in_session(payload)
            self._session.commit()
        except Exception:
            self._session.rollback()
            raise

        loaded = self._repo.get_by_id_with_details(conn.id)
        if loaded is None:
            raise InfraFlowError(
                "Created connection could not be reloaded.",
                code="DATABASE_ERROR",
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        return _to_detail(loaded)

    def get_connection(self, connection_id: str) -> ConnectionDetailResponse:
        conn = self._repo.get_by_id_with_details(connection_id)
        if conn is None:
            raise InfraFlowError(
                "Connection not found.",
                code="CONNECTION_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        return _to_detail(conn)

    def update_connection(
        self, connection_id: str, payload: ConnectionUpdateRequest
    ) -> ConnectionDetailResponse:
        conn = self._repo.get_by_id_with_details(connection_id)
        if conn is None:
            raise InfraFlowError(
                "Connection not found.",
                code="CONNECTION_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        src, dst, resolved_env, src_asgn_id, dst_asgn_id = self._validate_endpoints(
            payload.source_component_id,
            payload.destination_component_id,
            allow_existing_archived_pair=(
                conn.source_component_id,
                conn.destination_component_id,
            ),
            requested_env=payload.environment or conn.environment,
            source_assignment_id=payload.source_assignment_id,
            destination_assignment_id=payload.destination_assignment_id,
        )
        if conn.status == "active":
            self._validate_no_duplicate_active_connection(
                payload.source_component_id,
                payload.destination_component_id,
                environment=resolved_env,
                source_name=src.name,
                dest_name=dst.name,
                exclude_connection_id=conn.id,
            )
        conn.environment = resolved_env
        conn.source_assignment_id = src_asgn_id
        conn.destination_assignment_id = dst_asgn_id

        now = utc_now()
        try:
            conn.name = payload.name
            conn.source_component_id = payload.source_component_id
            conn.destination_component_id = payload.destination_component_id
            conn.purpose = payload.purpose
            conn.description = payload.description
            conn.updated_at = now

            # Atomically replace ports while preserving existing rows that match (protocol, port)
            existing_by_key = {(p.protocol, p.port): p for p in list(conn.ports)}
            incoming_keys = {(p.protocol, p.port) for p in payload.ports}

            for key, old_port in existing_by_key.items():
                if key not in incoming_keys:
                    self._session.delete(old_port)
                    conn.ports.remove(old_port)

            self._session.flush()

            for p_in in payload.ports:
                key = (p_in.protocol, p_in.port)
                if key in existing_by_key:
                    existing_port = existing_by_key[key]
                    existing_port.description = p_in.description
                    existing_port.updated_at = now
                else:
                    conn.ports.append(
                        ConnectionPort(
                            id=f"cport_{uuid4().hex[:16]}",
                            connection_id=conn.id,
                            protocol=p_in.protocol,
                            port=p_in.port,
                            description=p_in.description,
                            created_at=now,
                            updated_at=now,
                        )
                    )

            self._session.commit()
            self._session.expire_all()
        except Exception:
            self._session.rollback()
            raise

        refreshed = self._repo.get_by_id_with_details(connection_id)
        return _to_detail(refreshed or conn)

    def archive_connection(self, connection_id: str) -> ConnectionDetailResponse:
        conn = self._repo.get_by_id_with_details(connection_id)
        if conn is None:
            raise InfraFlowError(
                "Connection not found.",
                code="CONNECTION_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        if conn.status != "archived":
            now = utc_now()
            conn.status = "archived"
            conn.archived_at = now
            conn.updated_at = now
            self._session.commit()

        refreshed = self._repo.get_by_id_with_details(connection_id)
        return _to_detail(refreshed or conn)

    def restore_connection(self, connection_id: str) -> ConnectionDetailResponse:
        conn = self._repo.get_by_id_with_details(connection_id)
        if conn is None:
            raise InfraFlowError(
                "Connection not found.",
                code="CONNECTION_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        if conn.status != "active":
            self._validate_no_duplicate_active_connection(
                conn.source_component_id,
                conn.destination_component_id,
                environment=conn.environment,
                source_name=conn.source_component.name,
                dest_name=conn.destination_component.name,
                exclude_connection_id=conn.id,
            )
            now = utc_now()
            conn.status = "active"
            conn.archived_at = None
            conn.updated_at = now
            self._session.commit()

        refreshed = self._repo.get_by_id_with_details(connection_id)
        return _to_detail(refreshed or conn)

    def delete_archived_connection(self, connection_id: str) -> None:
        """Permanently delete an archived connection after releasing diagram and test FKs."""
        from sqlalchemy import update

        from app.models.diagram import DiagramEdge
        from app.models.network_test import NetworkTest

        conn = self._repo.get_by_id_with_details(connection_id)
        if conn is None:
            raise InfraFlowError(
                "Connection not found.",
                code="CONNECTION_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        if conn.status != "archived":
            raise InfraFlowError(
                "Only archived connections can be permanently deleted. Archive the connection first.",
                code="MUST_BE_ARCHIVED_BEFORE_DELETE",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        try:
            self._session.execute(
                update(DiagramEdge)
                .where(DiagramEdge.connection_id == connection_id)
                .values(connection_id=None)
            )
            self._session.execute(
                update(NetworkTest)
                .where(NetworkTest.connection_id == connection_id)
                .values(connection_id=None, connection_port_id=None)
            )
            self._session.delete(conn)
            self._session.commit()
        except Exception:
            self._session.rollback()
            raise
