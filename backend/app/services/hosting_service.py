from __future__ import annotations

from uuid import uuid4

from fastapi import status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.exceptions import InfraFlowError
from app.models.component import InfrastructureComponent
from app.models.hosting import ComponentEnvironmentAssignment, HostingRelationship, utc_now
from app.models.zone import Zone
from app.schemas.component import IPAddressResponse
from app.schemas.hosting import (
    ComponentEnvironmentAssignmentCreateRequest,
    ComponentEnvironmentAssignmentResponse,
    ComponentEnvironmentAssignmentUpdateRequest,
    ComponentHostingSummaryResponse,
    DirectHostedItem,
    HostingComponentBrief,
    HostingHierarchyAncestor,
    HostingRelationshipCreateRequest,
    HostingRelationshipResponse,
    HostingRelationshipUpdateRequest,
)


def _to_assignment_response(
    asgn: ComponentEnvironmentAssignment,
) -> ComponentEnvironmentAssignmentResponse:
    ips = sorted(
        asgn.ip_addresses,
        key=lambda ip: (not ip.is_primary, ip.created_at, ip.id),
    )
    return ComponentEnvironmentAssignmentResponse(
        id=asgn.id,
        component_id=asgn.component_id,
        environment=asgn.environment,  # type: ignore[arg-type]
        custom_environment_label=asgn.custom_environment_label,
        zone_id=asgn.zone_id,
        zone_name=asgn.zone.name if asgn.zone is not None else None,
        owner=asgn.owner,
        description=asgn.description,
        status=asgn.status,  # type: ignore[arg-type]
        ip_addresses=[IPAddressResponse.model_validate(ip) for ip in ips],
        archived_at=asgn.archived_at,
        created_at=asgn.created_at,
        updated_at=asgn.updated_at,
    )


def _to_hosting_response(rel: HostingRelationship) -> HostingRelationshipResponse:
    return HostingRelationshipResponse(
        id=rel.id,
        host_component_id=rel.host_component_id,
        host_component=HostingComponentBrief(
            id=rel.host_component.id,
            name=rel.host_component.name,
            component_type=rel.host_component.component_type,  # type: ignore[arg-type]
            status=rel.host_component.status,  # type: ignore[arg-type]
        ),
        hosted_component_id=rel.hosted_component_id,
        hosted_component=HostingComponentBrief(
            id=rel.hosted_component.id,
            name=rel.hosted_component.name,
            component_type=rel.hosted_component.component_type,  # type: ignore[arg-type]
            status=rel.hosted_component.status,  # type: ignore[arg-type]
        ),
        relationship_type=rel.relationship_type,  # type: ignore[arg-type]
        description=rel.description,
        status=rel.status,  # type: ignore[arg-type]
        archived_at=rel.archived_at,
        created_at=rel.created_at,
        updated_at=rel.updated_at,
    )


class HostingService:
    """Manages multi-environment component assignments and physical/virtual hosting hierarchy."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def _get_component_or_404(self, component_id: str) -> InfrastructureComponent:
        comp = self._session.get(InfrastructureComponent, component_id)
        if comp is None:
            raise InfraFlowError(
                "Infrastructure component not found.",
                code="COMPONENT_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        return comp

    def _validate_zone_for_environment(self, zone_id: str | None, environment: str) -> None:
        if zone_id is None:
            return
        zone = self._session.get(Zone, zone_id)
        if zone is None:
            raise InfraFlowError(
                "Selected Zone does not exist.",
                code="ZONE_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        if zone.status != "active":
            raise InfraFlowError(
                f"Archived Zone '{zone.name}' cannot be assigned.",
                code="ARCHIVED_ZONE_NOT_ALLOWED",
                status_code=status.HTTP_409_CONFLICT,
            )
        if zone.environment != environment:
            raise InfraFlowError(
                f"Zone '{zone.name}' ({zone.environment}) does not match assignment environment '{environment}'.",
                code="ZONE_ENVIRONMENT_MISMATCH",
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            )

    def _sync_primary_component_fields(self, comp: InfrastructureComponent) -> None:
        """Keep legacy component.environment / zone_id mirrored to the first active assignment."""
        active_asgns = list(
            self._session.scalars(
                select(ComponentEnvironmentAssignment)
                .where(
                    ComponentEnvironmentAssignment.component_id == comp.id,
                    ComponentEnvironmentAssignment.status == "active",
                )
                .order_by(ComponentEnvironmentAssignment.created_at.asc())
            )
        )
        if active_asgns:
            primary = active_asgns[0]
            comp.environment = primary.environment
            comp.custom_environment_label = primary.custom_environment_label
            comp.zone_id = primary.zone_id

    # ------------------------------------------------------------------
    # Component Environment Assignments
    # ------------------------------------------------------------------

    def list_assignments(self, component_id: str) -> list[ComponentEnvironmentAssignmentResponse]:
        self._get_component_or_404(component_id)
        rows = list(
            self._session.scalars(
                select(ComponentEnvironmentAssignment)
                .options(
                    selectinload(ComponentEnvironmentAssignment.zone),
                    selectinload(ComponentEnvironmentAssignment.ip_addresses),
                )
                .where(ComponentEnvironmentAssignment.component_id == component_id)
                .order_by(
                    ComponentEnvironmentAssignment.status.asc(),
                    ComponentEnvironmentAssignment.created_at.asc(),
                )
            )
        )
        return [_to_assignment_response(r) for r in rows]

    def create_assignment(
        self,
        component_id: str,
        payload: ComponentEnvironmentAssignmentCreateRequest,
    ) -> ComponentEnvironmentAssignmentResponse:
        comp = self._get_component_or_404(component_id)
        if comp.status != "active":
            raise InfraFlowError(
                "Cannot add an environment assignment to an archived component. Restore it first.",
                code="ARCHIVED_COMPONENT_NOT_ALLOWED",
                status_code=status.HTTP_409_CONFLICT,
            )

        existing = self._session.scalars(
            select(ComponentEnvironmentAssignment).where(
                ComponentEnvironmentAssignment.component_id == component_id,
                ComponentEnvironmentAssignment.environment == payload.environment,
                ComponentEnvironmentAssignment.status == "active",
            )
        ).first()
        if existing is not None:
            raise InfraFlowError(
                f"Component '{comp.name}' already has an active assignment for '{payload.environment}'.",
                code="DUPLICATE_ENVIRONMENT_ASSIGNMENT",
                status_code=status.HTTP_409_CONFLICT,
            )

        self._validate_zone_for_environment(payload.zone_id, payload.environment)

        now = utc_now()
        asgn = ComponentEnvironmentAssignment(
            id=f"asgn_{uuid4().hex[:16]}",
            component_id=component_id,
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
        self._session.add(asgn)
        self._session.flush()
        self._sync_primary_component_fields(comp)
        self._session.commit()

        loaded = self._session.scalars(
            select(ComponentEnvironmentAssignment)
            .options(
                selectinload(ComponentEnvironmentAssignment.zone),
                selectinload(ComponentEnvironmentAssignment.ip_addresses),
            )
            .where(ComponentEnvironmentAssignment.id == asgn.id)
        ).one()
        return _to_assignment_response(loaded)

    def update_assignment(
        self,
        component_id: str,
        assignment_id: str,
        payload: ComponentEnvironmentAssignmentUpdateRequest,
    ) -> ComponentEnvironmentAssignmentResponse:
        comp = self._get_component_or_404(component_id)
        asgn = self._session.scalars(
            select(ComponentEnvironmentAssignment)
            .options(
                selectinload(ComponentEnvironmentAssignment.zone),
                selectinload(ComponentEnvironmentAssignment.ip_addresses),
            )
            .where(
                ComponentEnvironmentAssignment.id == assignment_id,
                ComponentEnvironmentAssignment.component_id == component_id,
            )
        ).first()
        if asgn is None:
            raise InfraFlowError(
                "Component environment assignment not found.",
                code="ASSIGNMENT_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        fields_set = payload.model_fields_set
        if "zone_id" in fields_set:
            self._validate_zone_for_environment(payload.zone_id, asgn.environment)
            asgn.zone_id = payload.zone_id
        if "owner" in fields_set:
            asgn.owner = payload.owner
        if "description" in fields_set:
            asgn.description = payload.description
        if "custom_environment_label" in fields_set:
            asgn.custom_environment_label = (
                payload.custom_environment_label if asgn.environment == "other" else None
            )
        asgn.updated_at = utc_now()
        self._sync_primary_component_fields(comp)
        self._session.commit()
        self._session.expire_all()

        reloaded = self._session.scalars(
            select(ComponentEnvironmentAssignment)
            .options(
                selectinload(ComponentEnvironmentAssignment.zone),
                selectinload(ComponentEnvironmentAssignment.ip_addresses),
            )
            .where(ComponentEnvironmentAssignment.id == assignment_id)
        ).one()
        return _to_assignment_response(reloaded)

    def archive_assignment(
        self, component_id: str, assignment_id: str
    ) -> ComponentEnvironmentAssignmentResponse:
        comp = self._get_component_or_404(component_id)
        asgn = self._session.scalars(
            select(ComponentEnvironmentAssignment)
            .options(
                selectinload(ComponentEnvironmentAssignment.zone),
                selectinload(ComponentEnvironmentAssignment.ip_addresses),
            )
            .where(
                ComponentEnvironmentAssignment.id == assignment_id,
                ComponentEnvironmentAssignment.component_id == component_id,
            )
        ).first()
        if asgn is None:
            raise InfraFlowError(
                "Component environment assignment not found.",
                code="ASSIGNMENT_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        if asgn.status != "archived":
            now = utc_now()
            asgn.status = "archived"
            asgn.archived_at = now
            asgn.updated_at = now
            # Never automatically archive the underlying InfrastructureComponent!
            self._sync_primary_component_fields(comp)
            self._session.commit()

        reloaded = self._session.scalars(
            select(ComponentEnvironmentAssignment)
            .options(
                selectinload(ComponentEnvironmentAssignment.zone),
                selectinload(ComponentEnvironmentAssignment.ip_addresses),
            )
            .where(ComponentEnvironmentAssignment.id == assignment_id)
        ).one()
        return _to_assignment_response(reloaded)

    def restore_assignment(
        self, component_id: str, assignment_id: str
    ) -> ComponentEnvironmentAssignmentResponse:
        comp = self._get_component_or_404(component_id)
        asgn = self._session.scalars(
            select(ComponentEnvironmentAssignment)
            .options(
                selectinload(ComponentEnvironmentAssignment.zone),
                selectinload(ComponentEnvironmentAssignment.ip_addresses),
            )
            .where(
                ComponentEnvironmentAssignment.id == assignment_id,
                ComponentEnvironmentAssignment.component_id == component_id,
            )
        ).first()
        if asgn is None:
            raise InfraFlowError(
                "Component environment assignment not found.",
                code="ASSIGNMENT_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        if asgn.status != "active":
            dup = self._session.scalars(
                select(ComponentEnvironmentAssignment).where(
                    ComponentEnvironmentAssignment.component_id == component_id,
                    ComponentEnvironmentAssignment.environment == asgn.environment,
                    ComponentEnvironmentAssignment.status == "active",
                    ComponentEnvironmentAssignment.id != assignment_id,
                )
            ).first()
            if dup is not None:
                raise InfraFlowError(
                    f"Component '{comp.name}' already has an active assignment for '{asgn.environment}'.",
                    code="DUPLICATE_ENVIRONMENT_ASSIGNMENT",
                    status_code=status.HTTP_409_CONFLICT,
                )
            now = utc_now()
            asgn.status = "active"
            asgn.archived_at = None
            asgn.updated_at = now
            self._sync_primary_component_fields(comp)
            self._session.commit()

        reloaded = self._session.scalars(
            select(ComponentEnvironmentAssignment)
            .options(
                selectinload(ComponentEnvironmentAssignment.zone),
                selectinload(ComponentEnvironmentAssignment.ip_addresses),
            )
            .where(ComponentEnvironmentAssignment.id == assignment_id)
        ).one()
        return _to_assignment_response(reloaded)

    # ------------------------------------------------------------------
    # Hosting Relationships (Full-Graph Cycle Validation & Strict Isolation)
    # ------------------------------------------------------------------

    def _validate_no_hosting_cycle(
        self,
        host_id: str,
        hosted_id: str,
        *,
        exclude_relationship_id: str | None = None,
    ) -> None:
        """Walk the entire active hosting graph upward from host_id to reject any cycle."""
        if host_id == hosted_id:
            raise InfraFlowError(
                "A component cannot host itself.",
                code="SELF_HOSTING_NOT_ALLOWED",
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            )

        stmt = select(
            HostingRelationship.id,
            HostingRelationship.host_component_id,
            HostingRelationship.hosted_component_id,
        ).where(HostingRelationship.status == "active")
        if exclude_relationship_id:
            stmt = stmt.where(HostingRelationship.id != exclude_relationship_id)

        parent_by_child: dict[str, str] = {}
        for _, h_id, c_id in self._session.execute(stmt).fetchall():
            parent_by_child[c_id] = h_id

        # Check if hosted_id is an ancestor of host_id (which would create host -> hosted -> ... -> host)
        visited: set[str] = {hosted_id}
        cursor: str | None = host_id
        while cursor is not None:
            if cursor in visited:
                raise InfraFlowError(
                    "Circular hosting relationship detected across the active hosting hierarchy.",
                    code="HOSTING_CYCLE_DETECTED",
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                )
            visited.add(cursor)
            cursor = parent_by_child.get(cursor)

    def list_hosting_relationships(
        self,
        *,
        host_component_id: str | None = None,
        hosted_component_id: str | None = None,
        status_filter: str = "active",
    ) -> list[HostingRelationshipResponse]:
        stmt = select(HostingRelationship).options(
            selectinload(HostingRelationship.host_component),
            selectinload(HostingRelationship.hosted_component),
        )
        if host_component_id:
            stmt = stmt.where(HostingRelationship.host_component_id == host_component_id)
        if hosted_component_id:
            stmt = stmt.where(HostingRelationship.hosted_component_id == hosted_component_id)
        if status_filter in ("active", "archived"):
            stmt = stmt.where(HostingRelationship.status == status_filter)
        stmt = stmt.order_by(HostingRelationship.created_at.desc())
        rows = list(self._session.scalars(stmt))
        return [_to_hosting_response(r) for r in rows]

    def create_hosting_relationship(
        self, payload: HostingRelationshipCreateRequest
    ) -> HostingRelationshipResponse:
        if payload.host_component_id == payload.hosted_component_id:
            raise InfraFlowError(
                "A component cannot host itself.",
                code="SELF_HOSTING_NOT_ALLOWED",
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            )

        host = self._get_component_or_404(payload.host_component_id)
        hosted = self._get_component_or_404(payload.hosted_component_id)
        if host.status != "active":
            raise InfraFlowError(
                f"Archived component '{host.name}' cannot act as an active host.",
                code="ARCHIVED_COMPONENT_NOT_ALLOWED",
                status_code=status.HTTP_409_CONFLICT,
            )
        if hosted.status != "active":
            raise InfraFlowError(
                f"Archived component '{hosted.name}' cannot be assigned to an active host.",
                code="ARCHIVED_COMPONENT_NOT_ALLOWED",
                status_code=status.HTTP_409_CONFLICT,
            )

        existing_primary = self._session.scalars(
            select(HostingRelationship).where(
                HostingRelationship.hosted_component_id == payload.hosted_component_id,
                HostingRelationship.status == "active",
            )
        ).first()
        if existing_primary is not None:
            raise InfraFlowError(
                f"Component '{hosted.name}' already has an active primary host. "
                "Archive or update the existing hosting relationship first.",
                code="PRIMARY_HOST_CONFLICT",
                status_code=status.HTTP_409_CONFLICT,
            )

        self._validate_no_hosting_cycle(payload.host_component_id, payload.hosted_component_id)

        now = utc_now()
        rel = HostingRelationship(
            id=f"host_{uuid4().hex[:16]}",
            host_component_id=payload.host_component_id,
            hosted_component_id=payload.hosted_component_id,
            relationship_type=payload.relationship_type,
            description=payload.description,
            status="active",
            archived_at=None,
            created_at=now,
            updated_at=now,
        )
        self._session.add(rel)
        self._session.commit()

        loaded = self._session.scalars(
            select(HostingRelationship)
            .options(
                selectinload(HostingRelationship.host_component),
                selectinload(HostingRelationship.hosted_component),
            )
            .where(HostingRelationship.id == rel.id)
        ).one()
        return _to_hosting_response(loaded)

    def update_hosting_relationship(
        self, relationship_id: str, payload: HostingRelationshipUpdateRequest
    ) -> HostingRelationshipResponse:
        rel = self._session.scalars(
            select(HostingRelationship)
            .options(
                selectinload(HostingRelationship.host_component),
                selectinload(HostingRelationship.hosted_component),
            )
            .where(HostingRelationship.id == relationship_id)
        ).first()
        if rel is None:
            raise InfraFlowError(
                "Hosting relationship not found.",
                code="HOSTING_RELATIONSHIP_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        fields_set = payload.model_fields_set
        if "host_component_id" in fields_set and payload.host_component_id is not None:
            new_host = self._get_component_or_404(payload.host_component_id)
            if new_host.status != "active":
                raise InfraFlowError(
                    f"Archived component '{new_host.name}' cannot act as an active host.",
                    code="ARCHIVED_COMPONENT_NOT_ALLOWED",
                    status_code=status.HTTP_409_CONFLICT,
                )
            if rel.status == "active":
                self._validate_no_hosting_cycle(
                    payload.host_component_id,
                    rel.hosted_component_id,
                    exclude_relationship_id=rel.id,
                )
            rel.host_component_id = payload.host_component_id

        if "relationship_type" in fields_set and payload.relationship_type is not None:
            rel.relationship_type = payload.relationship_type
        if "description" in fields_set:
            rel.description = payload.description
        rel.updated_at = utc_now()
        self._session.commit()
        self._session.expire_all()

        reloaded = self._session.scalars(
            select(HostingRelationship)
            .options(
                selectinload(HostingRelationship.host_component),
                selectinload(HostingRelationship.hosted_component),
            )
            .where(HostingRelationship.id == relationship_id)
        ).one()
        return _to_hosting_response(reloaded)

    def archive_hosting_relationship(self, relationship_id: str) -> HostingRelationshipResponse:
        rel = self._session.scalars(
            select(HostingRelationship)
            .options(
                selectinload(HostingRelationship.host_component),
                selectinload(HostingRelationship.hosted_component),
            )
            .where(HostingRelationship.id == relationship_id)
        ).first()
        if rel is None:
            raise InfraFlowError(
                "Hosting relationship not found.",
                code="HOSTING_RELATIONSHIP_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        if rel.status != "archived":
            now = utc_now()
            rel.status = "archived"
            rel.archived_at = now
            rel.updated_at = now
            self._session.commit()

        reloaded = self._session.scalars(
            select(HostingRelationship)
            .options(
                selectinload(HostingRelationship.host_component),
                selectinload(HostingRelationship.hosted_component),
            )
            .where(HostingRelationship.id == relationship_id)
        ).one()
        return _to_hosting_response(reloaded)

    def get_component_hosting_summary(
        self,
        component_id: str,
        *,
        environment: str | None = None,
    ) -> ComponentHostingSummaryResponse:
        """Build ancestor chain & direct hosted components with strict environment isolation."""
        self._get_component_or_404(component_id)

        # Load all active hosting relationships with endpoints
        active_rels = list(
            self._session.scalars(
                select(HostingRelationship)
                .options(
                    selectinload(HostingRelationship.host_component),
                    selectinload(HostingRelationship.hosted_component).selectinload(
                        InfrastructureComponent.environment_assignments
                    ),
                )
                .where(HostingRelationship.status == "active")
            )
        )
        by_hosted: dict[str, HostingRelationship] = {
            r.hosted_component_id: r for r in active_rels
        }
        by_host: dict[str, list[HostingRelationship]] = {}
        for r in active_rels:
            by_host.setdefault(r.host_component_id, []).append(r)

        # Walk upward for ancestors (direct host is depth 1)
        ancestors: list[HostingHierarchyAncestor] = []
        seen: set[str] = {component_id}
        cur_id = component_id
        depth = 1
        while cur_id in by_hosted:
            rel = by_hosted[cur_id]
            host = rel.host_component
            if host.id in seen:
                break
            seen.add(host.id)
            ancestors.append(
                HostingHierarchyAncestor(
                    relationship_id=rel.id,
                    component_id=host.id,
                    name=host.name,
                    component_type=host.component_type,  # type: ignore[arg-type]
                    relationship_type=rel.relationship_type,  # type: ignore[arg-type]
                    depth=depth,
                )
            )
            cur_id = host.id
            depth += 1

        hosted_on = ancestors[0] if ancestors else None

        # Direct hosted children (filtered by environment when requested to prevent cross-env leakage!)
        direct_rels = by_host.get(component_id, [])
        direct_items: list[DirectHostedItem] = []
        for rel in direct_rels:
            child = rel.hosted_component
            if environment and environment != "unspecified":
                child_active_envs = {
                    a.environment for a in child.environment_assignments if a.status == "active"
                }
                if environment not in child_active_envs:
                    continue
            direct_items.append(
                DirectHostedItem(
                    relationship_id=rel.id,
                    component_id=child.id,
                    name=child.name,
                    component_type=child.component_type,  # type: ignore[arg-type]
                    relationship_type=rel.relationship_type,  # type: ignore[arg-type]
                    status=child.status,  # type: ignore[arg-type]
                )
            )

        # Shared infrastructure detection:
        # 1) If this component hosts 2+ active children, OR
        # 2) If its direct host hosts 2+ active children (siblings share the same machine!)
        shared_machine = len(direct_rels) > 1
        shared_across_envs = False

        if hosted_on is not None:
            sibling_rels = by_host.get(hosted_on.component_id, [])
            if len(sibling_rels) > 1:
                shared_machine = True
                sibling_envs: set[str] = set()
                for sr in sibling_rels:
                    for a in sr.hosted_component.environment_assignments:
                        if a.status == "active":
                            sibling_envs.add(a.environment)
                if len(sibling_envs) > 1:
                    shared_across_envs = True

        if len(direct_rels) > 1:
            child_envs: set[str] = set()
            for dr in direct_rels:
                for a in dr.hosted_component.environment_assignments:
                    if a.status == "active":
                        child_envs.add(a.environment)
            if len(child_envs) > 1:
                shared_across_envs = True

        return ComponentHostingSummaryResponse(
            component_id=component_id,
            hosted_on=hosted_on,
            ancestors=ancestors,
            direct_hosted_components=direct_items,
            total_active_hosted_count=len(direct_rels),
            shared_infrastructure=shared_machine,
            shared_across_environments=shared_across_envs,
        )
