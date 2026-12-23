from __future__ import annotations

import math
from uuid import uuid4

from fastapi import status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.exceptions import InfraFlowError
from app.models.component import ComponentIPAddress, InfrastructureComponent, utc_now
from app.models.hosting import ComponentEnvironmentAssignment, HostingRelationship
from app.repositories.component_repository import ComponentRepository
from app.repositories.zone_repository import ZoneRepository
from app.schemas.component import (
    ComponentCreateRequest,
    ComponentDetailResponse,
    ComponentLinkSummary,
    ComponentSortBy,
    ComponentSummaryResponse,
    ComponentType,
    ComponentUpdateRequest,
    IPAddressCreateInput,
    IPAddressResponse,
    IPAddressUpdateInput,
    IPConflictCheckRequest,
    IPConflictCheckResponse,
    IPConflictItem,
    LinkedDiagramRef,
    PaginatedComponentsResponse,
    SmartAddComponentsRequest,
    SmartAddComponentsResponse,
    SortOrder,
    parse_and_normalize_ip,
)
from app.schemas.diagram import VisualNodeType


def map_component_type_to_visual_type(component_type: ComponentType | str) -> VisualNodeType:
    """Map an infrastructure component classification to a default Phase 1 visual node category."""
    mapping: dict[str, VisualNodeType] = {
        "physical_machine": "generic_server",
        "virtual_machine": "generic_server",
        "application_server": "generic_server",
        "web_server": "generic_server",
        "database_server": "generic_server",
        "cache_server": "generic_server",
        "monitoring_server": "generic_server",
        "load_balancer": "generic_device",
        "firewall": "generic_device",
        "router": "generic_device",
        "switch": "generic_device",
        "reverse_proxy": "generic_service",
        "external_service": "generic_external_entity",
        "custom": "generic_custom_node",
    }
    return mapping.get(component_type, "generic_custom_node")


def get_primary_ip_address(component: InfrastructureComponent) -> str | None:
    if not component.ip_addresses:
        return None
    for ip in component.ip_addresses:
        if ip.is_primary:
            return ip.address
    return component.ip_addresses[0].address


def _extract_hosting_hints(
    component: InfrastructureComponent,
) -> tuple[list[str], str | None, bool]:
    active_envs = list(
        dict.fromkeys(
            a.environment
            for a in getattr(component, "environment_assignments", [])
            if a.status == "active"
        )
    )
    if not active_envs and component.environment:
        active_envs = [component.environment]

    hosted_on_name: str | None = None
    active_parent_rels = [
        r for r in getattr(component, "hosted_by_relationships", []) if r.status == "active"
    ]
    if active_parent_rels and active_parent_rels[0].host_component is not None:
        hosted_on_name = active_parent_rels[0].host_component.name

    active_child_rels = [
        r for r in getattr(component, "hosting_relationships", []) if r.status == "active"
    ]
    shared_infra = len(active_child_rels) > 1 or len(active_envs) > 1
    return active_envs, hosted_on_name, shared_infra


def build_component_link_summary(component: InfrastructureComponent) -> ComponentLinkSummary:
    sorted_ips = sorted(
        component.ip_addresses,
        key=lambda ip: (not ip.is_primary, ip.created_at, ip.id),
    )
    assigned_envs, hosted_on_name, shared_infra = _extract_hosting_hints(component)
    return ComponentLinkSummary(
        id=component.id,
        name=component.name,
        component_type=component.component_type,  # type: ignore[arg-type]
        custom_type_label=component.custom_type_label,
        hostname=component.hostname,
        environment=component.environment,  # type: ignore[arg-type]
        custom_environment_label=component.custom_environment_label,
        zone_id=component.zone_id,
        zone_name=component.zone.name if component.zone is not None else None,
        operating_system=component.operating_system,
        owner=component.owner,
        status=component.status,  # type: ignore[arg-type]
        primary_ip=get_primary_ip_address(component),
        ip_addresses=[IPAddressResponse.model_validate(ip) for ip in sorted_ips],
        assigned_environments=assigned_envs,  # type: ignore[arg-type]
        hosted_on_name=hosted_on_name,
        shared_infrastructure=shared_infra,
    )


def _to_summary_response(component: InfrastructureComponent) -> ComponentSummaryResponse:
    unique_diagram_ids = {node.diagram_id for node in component.diagram_nodes}
    assigned_envs, hosted_on_name, shared_infra = _extract_hosting_hints(component)
    return ComponentSummaryResponse(
        id=component.id,
        name=component.name,
        component_type=component.component_type,  # type: ignore[arg-type]
        custom_type_label=component.custom_type_label,
        hostname=component.hostname,
        environment=component.environment,  # type: ignore[arg-type]
        custom_environment_label=component.custom_environment_label,
        zone_id=component.zone_id,
        zone_name=component.zone.name if component.zone is not None else None,
        owner=component.owner,
        status=component.status,  # type: ignore[arg-type]
        primary_ip=get_primary_ip_address(component),
        ip_count=len(component.ip_addresses),
        diagram_count=len(unique_diagram_ids),
        assigned_environments=assigned_envs,  # type: ignore[arg-type]
        hosted_on_name=hosted_on_name,
        shared_infrastructure=shared_infra,
        created_at=component.created_at,
        updated_at=component.updated_at,
        archived_at=component.archived_at,
    )


def _to_detail_response(component: InfrastructureComponent) -> ComponentDetailResponse:
    sorted_ips = sorted(
        component.ip_addresses,
        key=lambda ip: (not ip.is_primary, ip.created_at, ip.id),
    )
    linked_diagrams = [
        LinkedDiagramRef(
            diagram_id=node.diagram_id,
            diagram_name=node.diagram.name if node.diagram is not None else node.diagram_id,
            node_id=node.id,
        )
        for node in sorted(component.diagram_nodes, key=lambda n: (n.created_at, n.id))
    ]
    return ComponentDetailResponse(
        id=component.id,
        name=component.name,
        component_type=component.component_type,  # type: ignore[arg-type]
        custom_type_label=component.custom_type_label,
        hostname=component.hostname,
        description=component.description,
        purpose=component.purpose,
        environment=component.environment,  # type: ignore[arg-type]
        custom_environment_label=component.custom_environment_label,
        zone_id=component.zone_id,
        zone_name=component.zone.name if component.zone is not None else None,
        operating_system=component.operating_system,
        cpu_cores=component.cpu_cores,
        memory_gb=component.memory_gb,
        storage_gb=component.storage_gb,
        additional_specs=component.additional_specs,
        owner=component.owner,
        status=component.status,  # type: ignore[arg-type]
        ip_addresses=[IPAddressResponse.model_validate(ip) for ip in sorted_ips],
        diagrams=linked_diagrams,
        created_at=component.created_at,
        updated_at=component.updated_at,
        archived_at=component.archived_at,
    )


class ComponentService:
    """Authoritative business logic for Infrastructure Inventory and Component IP addresses."""

    def __init__(self, session: Session) -> None:
        self._session = session
        self._repo = ComponentRepository(session)
        self._zone_repo = ZoneRepository(session)

    def _validate_zone_assignment(
        self,
        zone_id: str | None,
        environment: str,
        *,
        existing_zone_id: str | None = None,
    ) -> None:
        if zone_id is None:
            return
        zone = self._zone_repo.get_by_id(zone_id)
        if zone is None:
            raise InfraFlowError(
                "Referenced zone does not exist.",
                code="ZONE_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        if zone.status != "active" and zone_id != existing_zone_id:
            raise InfraFlowError(
                f"Archived zone '{zone.name}' cannot accept new component assignments.",
                code="ARCHIVED_ZONE_NOT_ALLOWED",
                status_code=status.HTTP_409_CONFLICT,
            )
        if zone.environment != environment:
            raise InfraFlowError(
                f"Component environment '{environment}' does not match zone '{zone.name}' "
                f"environment '{zone.environment}'.",
                code="ZONE_ENVIRONMENT_MISMATCH",
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            )

    def list_components(
        self,
        *,
        search: str | None = None,
        component_type: str | None = None,
        environment: str | None = None,
        status_filter: str | None = "active",
        sort_by: ComponentSortBy = "name",
        sort_order: SortOrder = "asc",
        page: int = 1,
        page_size: int = 20,
    ) -> PaginatedComponentsResponse:
        items, total = self._repo.list_paginated(
            search=search,
            component_type=component_type,
            environment=environment,
            status=status_filter,
            sort_by=sort_by,
            sort_order=sort_order,
            page=page,
            page_size=page_size,
        )
        total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1
        return PaginatedComponentsResponse(
            items=[_to_summary_response(c) for c in items],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    def create_component_in_session(
        self, payload: ComponentCreateRequest
    ) -> InfrastructureComponent:
        """Create an InfrastructureComponent and its IP records within the active transaction."""
        self._validate_zone_assignment(payload.zone_id, payload.environment)
        now = utc_now()
        component = InfrastructureComponent(
            id=f"comp_{uuid4().hex[:16]}",
            name=payload.name,
            component_type=payload.component_type,
            custom_type_label=payload.custom_type_label
            if payload.component_type == "custom"
            else None,
            hostname=payload.hostname,
            description=payload.description,
            purpose=payload.purpose,
            environment=payload.environment,
            custom_environment_label=payload.custom_environment_label
            if payload.environment == "other"
            else None,
            zone_id=payload.zone_id,
            operating_system=payload.operating_system,
            cpu_cores=payload.cpu_cores,
            memory_gb=payload.memory_gb,
            storage_gb=payload.storage_gb,
            additional_specs=payload.additional_specs,
            owner=payload.owner,
            status="active",
            archived_at=None,
            created_at=now,
            updated_at=now,
        )
        self._repo.add_component(component)
        self._session.flush()

        # Phase 9: Create initial ComponentEnvironmentAssignment automatically
        initial_assignment = ComponentEnvironmentAssignment(
            id=f"asgn_{uuid4().hex[:16]}",
            component_id=component.id,
            environment=payload.environment,
            custom_environment_label=payload.custom_environment_label
            if payload.environment == "other"
            else None,
            zone_id=payload.zone_id,
            owner=payload.owner,
            description=payload.description,
            status="active",
            archived_at=None,
            created_at=now,
            updated_at=now,
        )
        self._session.add(initial_assignment)
        self._session.flush()

        for ip_in in payload.ip_addresses:
            normalized_addr, addr_type = parse_and_normalize_ip(ip_in.address)
            ip_record = ComponentIPAddress(
                id=f"ip_{uuid4().hex[:16]}",
                component_id=component.id,
                environment_assignment_id=ip_in.environment_assignment_id or initial_assignment.id,
                address=normalized_addr,
                address_type=addr_type,
                label=ip_in.label,
                is_primary=ip_in.is_primary,
                created_at=now,
                updated_at=now,
            )
            component.ip_addresses.append(ip_record)

        self._session.flush()
        return component

    def create_component(self, payload: ComponentCreateRequest) -> ComponentDetailResponse:
        try:
            component = self.create_component_in_session(payload)
            self._session.commit()
        except Exception:
            self._session.rollback()
            raise

        loaded = self._repo.get_by_id_with_details(component.id)
        if loaded is None:
            raise InfraFlowError(
                "Created component could not be reloaded.",
                code="DATABASE_ERROR",
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        return _to_detail_response(loaded)

    def smart_add_components(
        self, payload: SmartAddComponentsRequest
    ) -> SmartAddComponentsResponse:
        """Atomically create multiple similar components with distinct names and IPs."""
        created_ids: list[str] = []
        try:
            for item in payload.items:
                ip_list = (
                    [
                        IPAddressCreateInput(
                            address=item.ip_address,
                            label=item.ip_label,
                            is_primary=True,
                        )
                    ]
                    if item.ip_address
                    else []
                )
                comp_req = ComponentCreateRequest(
                    name=item.name,
                    component_type=payload.component_type,
                    custom_type_label=payload.custom_type_label,
                    hostname=item.hostname,
                    description=payload.description,
                    purpose=payload.purpose,
                    environment=payload.environment,
                    custom_environment_label=payload.custom_environment_label,
                    zone_id=payload.zone_id,
                    operating_system=payload.operating_system,
                    cpu_cores=payload.cpu_cores,
                    memory_gb=payload.memory_gb,
                    storage_gb=payload.storage_gb,
                    additional_specs=payload.additional_specs,
                    owner=payload.owner,
                    ip_addresses=ip_list,
                )
                comp = self.create_component_in_session(comp_req)
                created_ids.append(comp.id)
            self._session.commit()
        except Exception:
            self._session.rollback()
            raise

        created_summaries: list[ComponentSummaryResponse] = []
        for comp_id in created_ids:
            loaded = self._repo.get_by_id_with_details(comp_id)
            if loaded is not None:
                created_summaries.append(_to_summary_response(loaded))

        return SmartAddComponentsResponse(
            created_count=len(created_summaries),
            items=created_summaries,
        )

    def get_component(self, component_id: str) -> ComponentDetailResponse:
        component = self._repo.get_by_id_with_details(component_id)
        if component is None:
            raise InfraFlowError(
                "Infrastructure component not found.",
                code="COMPONENT_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        return _to_detail_response(component)

    def update_component(
        self, component_id: str, payload: ComponentUpdateRequest
    ) -> ComponentDetailResponse:
        component = self._repo.get_by_id_with_details(component_id)
        if component is None:
            raise InfraFlowError(
                "Infrastructure component not found.",
                code="COMPONENT_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        fields_set = payload.model_fields_set
        target_env = (
            payload.environment
            if "environment" in fields_set and payload.environment is not None
            else component.environment
        )
        target_zone_id = payload.zone_id if "zone_id" in fields_set else component.zone_id
        self._validate_zone_assignment(
            target_zone_id,
            target_env,
            existing_zone_id=component.zone_id,
        )

        updatable_fields = (
            "name",
            "component_type",
            "custom_type_label",
            "hostname",
            "description",
            "purpose",
            "environment",
            "custom_environment_label",
            "zone_id",
            "operating_system",
            "cpu_cores",
            "memory_gb",
            "storage_gb",
            "additional_specs",
            "owner",
        )
        for field in updatable_fields:
            if field in fields_set:
                value = getattr(payload, field)
                if field in ("name", "component_type", "environment") and value is None:
                    continue
                setattr(component, field, value)

        if component.component_type != "custom":
            component.custom_type_label = None
        if component.environment != "other":
            component.custom_environment_label = None
        component.updated_at = utc_now()

        # Keep primary active environment assignment synced when environment/zone_id updated directly
        active_asgns = [a for a in component.environment_assignments if a.status == "active"]
        if active_asgns and ("environment" in fields_set or "zone_id" in fields_set):
            primary_asgn = active_asgns[0]
            if "environment" in fields_set:
                primary_asgn.environment = component.environment
                primary_asgn.custom_environment_label = component.custom_environment_label
            if "zone_id" in fields_set:
                primary_asgn.zone_id = component.zone_id
            primary_asgn.updated_at = component.updated_at

        try:
            self._session.commit()
            self._session.expire_all()
        except Exception:
            self._session.rollback()
            raise

        refreshed = self._repo.get_by_id_with_details(component_id)
        if refreshed is None:
            raise InfraFlowError(
                "Updated component could not be reloaded.",
                code="DATABASE_ERROR",
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        return _to_detail_response(refreshed)

    def archive_component(self, component_id: str) -> ComponentDetailResponse:
        component = self._repo.get_by_id_with_details(component_id)
        if component is None:
            raise InfraFlowError(
                "Infrastructure component not found.",
                code="COMPONENT_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        if component.status != "archived":
            now = utc_now()
            component.status = "archived"
            component.archived_at = now
            component.updated_at = now
            self._session.commit()

        refreshed = self._repo.get_by_id_with_details(component_id)
        return _to_detail_response(refreshed or component)

    def restore_component(self, component_id: str) -> ComponentDetailResponse:
        component = self._repo.get_by_id_with_details(component_id)
        if component is None:
            raise InfraFlowError(
                "Infrastructure component not found.",
                code="COMPONENT_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        if component.status != "active":
            now = utc_now()
            component.status = "active"
            component.archived_at = None
            component.updated_at = now
            self._session.commit()

        refreshed = self._repo.get_by_id_with_details(component_id)
        return _to_detail_response(refreshed or component)

    def delete_archived_component(self, component_id: str) -> None:
        """Permanently delete an archived component after safely releasing all FK references."""
        from sqlalchemy import delete, or_, select, update

        from app.models.connection import Connection
        from app.models.diagram import DiagramEdge, DiagramNode
        from app.models.discovery import DiscoveryHost, DiscoveryImportRecord
        from app.models.network_test import NetworkTest

        component = self._repo.get_by_id_with_details(component_id)
        if component is None:
            raise InfraFlowError(
                "Infrastructure component not found.",
                code="COMPONENT_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        if component.status != "archived":
            raise InfraFlowError(
                "Only archived components can be permanently deleted. Archive the component first.",
                code="MUST_BE_ARCHIVED_BEFORE_DELETE",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        # Check connections referencing this component
        linked_conns = list(
            self._session.scalars(
                select(Connection).where(
                    or_(
                        Connection.source_component_id == component_id,
                        Connection.destination_component_id == component_id,
                    )
                )
            )
        )
        active_conns = [c for c in linked_conns if c.status == "active"]
        if active_conns:
            raise InfraFlowError(
                f"Cannot permanently delete component while {len(active_conns)} active connection(s) "
                "still reference it. Archive or remove those connections first.",
                code="COMPONENT_HAS_ACTIVE_CONNECTIONS",
                status_code=status.HTTP_409_CONFLICT,
            )

        try:
            # Release archived connections referencing this component
            if linked_conns:
                conn_ids = [c.id for c in linked_conns]
                self._session.execute(
                    update(DiagramEdge)
                    .where(DiagramEdge.connection_id.in_(conn_ids))
                    .values(connection_id=None)
                )
                self._session.execute(
                    update(NetworkTest)
                    .where(NetworkTest.connection_id.in_(conn_ids))
                    .values(connection_id=None, connection_port_id=None)
                )
                for conn in linked_conns:
                    self._session.delete(conn)

            # Unlink visual diagram nodes (preserving diagram layout)
            self._session.execute(
                update(DiagramNode)
                .where(DiagramNode.component_id == component_id)
                .values(component_id=None)
            )
            # Nullify historical network test component refs
            self._session.execute(
                update(NetworkTest)
                .where(NetworkTest.execution_component_id == component_id)
                .values(execution_component_id=None)
            )
            self._session.execute(
                update(NetworkTest)
                .where(NetworkTest.target_component_id == component_id)
                .values(target_component_id=None)
            )
            # Release discovery references
            self._session.execute(
                update(DiscoveryHost)
                .where(DiscoveryHost.inventory_match_id == component_id)
                .values(inventory_match_id=None)
            )
            self._session.execute(
                delete(DiscoveryImportRecord).where(
                    DiscoveryImportRecord.component_id == component_id
                )
            )
            self._session.execute(
                delete(HostingRelationship).where(
                    or_(
                        HostingRelationship.host_component_id == component_id,
                        HostingRelationship.hosted_component_id == component_id,
                    )
                )
            )

            self._session.delete(component)
            self._session.commit()
        except Exception:
            self._session.rollback()
            raise

    def add_ip_address(
        self, component_id: str, payload: IPAddressCreateInput
    ) -> IPAddressResponse:
        component = self._repo.get_by_id_with_details(component_id)
        if component is None:
            raise InfraFlowError(
                "Infrastructure component not found.",
                code="COMPONENT_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        target_assignment_id = payload.environment_assignment_id
        if target_assignment_id is not None:
            matching_asgn = next(
                (a for a in component.environment_assignments if a.id == target_assignment_id),
                None,
            )
            if matching_asgn is None:
                raise InfraFlowError(
                    "Referenced environment assignment does not belong to this component.",
                    code="ASSIGNMENT_NOT_FOUND",
                    status_code=status.HTTP_404_NOT_FOUND,
                )
        else:
            active_asgns = [a for a in component.environment_assignments if a.status == "active"]
            target_assignment_id = active_asgns[0].id if active_asgns else None

        normalized_addr, addr_type = parse_and_normalize_ip(payload.address)
        if self._repo.has_duplicate_ip(
            component_id, normalized_addr, environment_assignment_id=target_assignment_id
        ):
            raise InfraFlowError(
                "This IP address is already registered on this component assignment.",
                code="DUPLICATE_IP_ADDRESS",
                status_code=status.HTTP_409_CONFLICT,
            )

        now = utc_now()
        should_be_primary = payload.is_primary or len(component.ip_addresses) == 0

        try:
            if should_be_primary:
                for existing in component.ip_addresses:
                    if existing.is_primary and existing.environment_assignment_id == target_assignment_id:
                        existing.is_primary = False
                        existing.updated_at = now

            ip_record = ComponentIPAddress(
                id=f"ip_{uuid4().hex[:16]}",
                component_id=component.id,
                environment_assignment_id=target_assignment_id,
                address=normalized_addr,
                address_type=addr_type,
                label=payload.label,
                is_primary=should_be_primary,
                created_at=now,
                updated_at=now,
            )
            self._repo.add_ip_address(ip_record)
            component.updated_at = now
            self._session.commit()
        except Exception:
            self._session.rollback()
            raise

        return IPAddressResponse.model_validate(ip_record)

    def update_ip_address(
        self, component_id: str, ip_id: str, payload: IPAddressUpdateInput
    ) -> IPAddressResponse:
        component = self._repo.get_by_id_with_details(component_id)
        if component is None:
            raise InfraFlowError(
                "Infrastructure component not found.",
                code="COMPONENT_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        ip_record = self._repo.get_ip_by_id(component_id, ip_id)
        if ip_record is None:
            raise InfraFlowError(
                "IP address not found for this component.",
                code="IP_ADDRESS_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        fields_set = payload.model_fields_set
        now = utc_now()

        if "address" in fields_set and payload.address is not None:
            normalized_addr, addr_type = parse_and_normalize_ip(payload.address)
            if self._repo.has_duplicate_ip(component_id, normalized_addr, exclude_ip_id=ip_id):
                raise InfraFlowError(
                    "This IP address is already registered on the component.",
                    code="DUPLICATE_IP_ADDRESS",
                    status_code=status.HTTP_409_CONFLICT,
                )
            ip_record.address = normalized_addr
            ip_record.address_type = addr_type

        if "label" in fields_set:
            ip_record.label = payload.label

        if "is_primary" in fields_set and payload.is_primary is not None:
            if payload.is_primary:
                for other in component.ip_addresses:
                    if other.id != ip_id and other.is_primary:
                        other.is_primary = False
                        other.updated_at = now
                ip_record.is_primary = True
            else:
                ip_record.is_primary = False
                # Ensure another IP becomes primary if any remain
                other_ips = [other for other in component.ip_addresses if other.id != ip_id]
                if other_ips and not any(o.is_primary for o in other_ips):
                    other_ips[0].is_primary = True
                    other_ips[0].updated_at = now

        ip_record.updated_at = now
        component.updated_at = now

        try:
            self._session.commit()
            self._session.expire_all()
        except Exception:
            self._session.rollback()
            raise

        return IPAddressResponse.model_validate(ip_record)

    def delete_ip_address(self, component_id: str, ip_id: str) -> None:
        component = self._repo.get_by_id_with_details(component_id)
        if component is None:
            raise InfraFlowError(
                "Infrastructure component not found.",
                code="COMPONENT_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        ip_record = self._repo.get_ip_by_id(component_id, ip_id)
        if ip_record is None:
            raise InfraFlowError(
                "IP address not found for this component.",
                code="IP_ADDRESS_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        was_primary = ip_record.is_primary
        now = utc_now()

        try:
            self._repo.delete_ip_address(ip_record)
            remaining = [other for other in component.ip_addresses if other.id != ip_id]
            if was_primary and remaining:
                remaining[0].is_primary = True
                remaining[0].updated_at = now
            component.updated_at = now
            self._session.commit()
        except Exception:
            self._session.rollback()
            raise

    def check_ip_conflicts(self, payload: IPConflictCheckRequest) -> IPConflictCheckResponse:
        """Return active components in the same environment already using any of the given IPs."""
        normalized_map: dict[str, str] = {}
        for raw in payload.addresses:
            cleaned = raw.strip()
            if not cleaned:
                continue
            try:
                norm, _ = parse_and_normalize_ip(cleaned)
                normalized_map[norm] = norm
            except ValueError:
                continue

        if not normalized_map:
            return IPConflictCheckResponse(conflicts=[])

        stmt = (
            select(ComponentIPAddress, InfrastructureComponent)
            .join(
                InfrastructureComponent,
                ComponentIPAddress.component_id == InfrastructureComponent.id,
            )
            .outerjoin(
                ComponentEnvironmentAssignment,
                ComponentIPAddress.environment_assignment_id == ComponentEnvironmentAssignment.id,
            )
            .where(
                InfrastructureComponent.status == "active",
                ComponentIPAddress.address.in_(list(normalized_map.keys())),
                or_(
                    (ComponentEnvironmentAssignment.environment == payload.environment)
                    & (ComponentEnvironmentAssignment.status == "active"),
                    ComponentIPAddress.environment_assignment_id.is_(None)
                    & (InfrastructureComponent.environment == payload.environment),
                ),
            )
            .order_by(InfrastructureComponent.name.asc())
        )
        if payload.exclude_component_id:
            stmt = stmt.where(InfrastructureComponent.id != payload.exclude_component_id)

        rows = self._session.execute(stmt).all()
        seen: set[tuple[str, str]] = set()
        conflicts: list[IPConflictItem] = []
        for ip_row, comp_row in rows:
            key = (ip_row.address, comp_row.id)
            if key in seen:
                continue
            seen.add(key)
            conflicts.append(
                IPConflictItem(
                    address=ip_row.address,
                    component_id=comp_row.id,
                    component_name=comp_row.name,
                    component_type=comp_row.component_type,  # type: ignore[arg-type]
                )
            )
        return IPConflictCheckResponse(conflicts=conflicts)
