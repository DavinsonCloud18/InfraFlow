from __future__ import annotations

import json
import math
from uuid import uuid4

from fastapi import status
from sqlalchemy import asc, desc, func, select
from sqlalchemy.orm import Session, joinedload, selectinload, sessionmaker

from app.core.config import get_settings
from app.core.exceptions import InfraFlowError
from app.models.component import ComponentIPAddress, InfrastructureComponent
from app.models.discovery import (
    DiscoveryHost,
    DiscoveryImportRecord,
    DiscoveryPortResult,
    DiscoverySession,
    utc_now,
)
from app.models.zone import Zone
from app.schemas.discovery import (
    DiscoveryBulkImportRequest,
    DiscoveryBulkImportResponse,
    DiscoveryHostImportRequest,
    DiscoveryHostResponse,
    DiscoveryImportRecordResponse,
    DiscoveryInventoryMatchSummary,
    DiscoveryLimitsResponse,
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
from app.services.discovery.executor import (
    ActiveDiscoveryLimitError,
    DiscoveryExecutionCoordinator,
    discovery_executor as default_discovery_executor,
)
from app.services.discovery.scope_validator import (
    DiscoveryScopeValidationError,
    validate_discovery_scope,
)


def _session_to_response(session_obj: DiscoverySession) -> DiscoverySessionResponse:
    hosts = session_obj.hosts or []
    return DiscoverySessionResponse(
        id=session_obj.id,
        name=session_obj.name,
        description=session_obj.description,
        target_scope=session_obj.target_scope,
        target_count=session_obj.target_count,
        discovery_methods=json.loads(session_obj.discovery_methods_json or '["icmp"]'),
        selected_ports=json.loads(session_obj.selected_ports_json or "[]"),
        execution_origin=session_obj.execution_origin,
        authorization_confirmed=session_obj.authorization_confirmed,
        authorization_confirmed_at=session_obj.authorization_confirmed_at,
        status=session_obj.status,  # type: ignore[arg-type]
        completed_targets=session_obj.completed_targets,
        error_count=session_obj.error_count,
        discovered_host_count=len(hosts),
        awaiting_review_count=sum(1 for h in hosts if h.import_status == "not_imported"),
        imported_count=sum(1 for h in hosts if h.import_status == "imported"),
        started_at=session_obj.started_at,
        completed_at=session_obj.completed_at,
        created_at=session_obj.created_at,
        updated_at=session_obj.updated_at,
    )


class DiscoveryService:
    """Authoritative orchestration for on-demand discovery sessions, results, matching, and selective import."""

    def __init__(
        self,
        session: Session,
        *,
        executor: DiscoveryExecutionCoordinator | None = None,
    ) -> None:
        self._session = session
        self._executor = executor or default_discovery_executor

    def get_overview(self) -> DiscoveryOverviewResponse:
        settings = get_settings()
        sessions = list(self._session.scalars(select(DiscoverySession)).all())
        hosts = list(self._session.scalars(select(DiscoveryHost)).all())

        return DiscoveryOverviewResponse(
            total_sessions=len(sessions),
            running_sessions=sum(1 for s in sessions if s.status == "running"),
            completed_sessions=sum(
                1 for s in sessions if s.status in ("completed", "completed_with_errors")
            ),
            total_discovered_hosts=len(hosts),
            awaiting_review_hosts=sum(1 for h in hosts if h.import_status == "not_imported"),
            imported_hosts=sum(1 for h in hosts if h.import_status == "imported"),
            limits=DiscoveryLimitsResponse(
                max_targets_per_session=settings.discovery_max_targets_per_session,
                max_ports_per_target=settings.discovery_max_ports_per_target,
                max_concurrency=settings.discovery_max_concurrency,
                per_operation_timeout_seconds=settings.discovery_per_operation_timeout_seconds,
                max_session_duration_seconds=settings.discovery_max_session_duration_seconds,
                max_active_sessions=settings.discovery_max_active_sessions,
                allow_public_ips=settings.discovery_allow_public_ips,
                execution_origin=settings.network_test_local_origin,
            ),
        )

    def create_session(
        self, payload: DiscoverySessionCreateRequest
    ) -> DiscoverySessionResponse:
        settings = get_settings()
        validated = self._validate_scope_or_raise(
            raw_target_scope=payload.target_scope,
            discovery_methods=payload.discovery_methods,
            selected_ports=payload.selected_ports,
        )

        now = utc_now()
        obj = DiscoverySession(
            id=str(uuid4()),
            name=payload.name,
            description=payload.description,
            target_scope=payload.target_scope,
            resolved_targets_json=json.dumps(validated.resolved_targets),
            target_count=validated.target_count,
            discovery_methods_json=json.dumps(validated.discovery_methods),
            selected_ports_json=json.dumps(validated.selected_ports),
            execution_origin=settings.network_test_local_origin,
            authorization_confirmed=False,
            authorization_confirmed_at=None,
            status="draft",
            completed_targets=0,
            error_count=0,
            created_at=now,
            updated_at=now,
        )
        self._session.add(obj)
        self._session.commit()
        return self.get_session(obj.id)

    def list_sessions(
        self,
        *,
        status_filter: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> PaginatedDiscoverySessionsResponse:
        stmt = select(DiscoverySession)
        if status_filter and status_filter != "all":
            stmt = stmt.where(DiscoverySession.status == status_filter)

        total = int(self._session.scalar(select(func.count()).select_from(stmt.subquery())) or 0)
        items_stmt = (
            stmt.options(selectinload(DiscoverySession.hosts))
            .order_by(desc(DiscoverySession.created_at), desc(DiscoverySession.id))
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        rows = list(self._session.scalars(items_stmt).unique().all())
        total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1
        return PaginatedDiscoverySessionsResponse(
            items=[_session_to_response(r) for r in rows],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    def get_session(self, session_id: str) -> DiscoverySessionResponse:
        obj = self._load_session_or_404(session_id)
        return _session_to_response(obj)

    def update_session(
        self,
        session_id: str,
        payload: DiscoverySessionUpdateRequest,
    ) -> DiscoverySessionResponse:
        obj = self._load_session_or_404(session_id)
        if obj.status != "draft":
            raise InfraFlowError(
                "Only draft discovery sessions can be modified before execution.",
                code="SESSION_NOT_EDITABLE",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        next_scope = payload.target_scope if payload.target_scope is not None else obj.target_scope
        next_methods = (
            payload.discovery_methods
            if payload.discovery_methods is not None
            else json.loads(obj.discovery_methods_json)
        )
        next_ports = (
            payload.selected_ports
            if payload.selected_ports is not None
            else json.loads(obj.selected_ports_json)
        )

        validated = self._validate_scope_or_raise(
            raw_target_scope=next_scope,
            discovery_methods=next_methods,
            selected_ports=next_ports,
        )

        if payload.name is not None:
            obj.name = payload.name.strip()
        if payload.description is not None:
            obj.description = payload.description.strip() or None
        obj.target_scope = next_scope
        obj.resolved_targets_json = json.dumps(validated.resolved_targets)
        obj.target_count = validated.target_count
        obj.discovery_methods_json = json.dumps(validated.discovery_methods)
        obj.selected_ports_json = json.dumps(validated.selected_ports)
        obj.updated_at = utc_now()

        self._session.commit()
        return self.get_session(obj.id)

    def validate_session(self, session_id: str) -> DiscoveryScopeValidationResponse:
        settings = get_settings()
        obj = self._load_session_or_404(session_id)
        methods = json.loads(obj.discovery_methods_json or '["icmp"]')
        ports = json.loads(obj.selected_ports_json or "[]")
        validated = self._validate_scope_or_raise(
            raw_target_scope=obj.target_scope,
            discovery_methods=methods,
            selected_ports=ports,
        )
        return DiscoveryScopeValidationResponse(
            valid=True,
            target_count=validated.target_count,
            resolved_targets_preview=validated.resolved_targets[:20],
            discovery_methods=validated.discovery_methods,  # type: ignore[arg-type]
            selected_ports=validated.selected_ports,
            estimated_max_operations=validated.estimated_max_operations,
            execution_origin=settings.network_test_local_origin,
            warnings=validated.warnings,
        )

    def start_session(
        self,
        session_id: str,
        payload: DiscoverySessionStartRequest,
        *,
        run_inline: bool = False,
    ) -> DiscoverySessionResponse:
        if not payload.authorization_confirmed:
            raise InfraFlowError(
                "Explicit user authorization confirmation is required before starting discovery.",
                code="AUTHORIZATION_REQUIRED",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        obj = self._load_session_or_404(session_id)
        if obj.status not in ("draft", "pending"):
            raise InfraFlowError(
                f"Cannot start discovery session in '{obj.status}' state. Create a new session to run discovery again.",
                code="SESSION_NOT_STARTABLE",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        methods = json.loads(obj.discovery_methods_json or '["icmp"]')
        ports = json.loads(obj.selected_ports_json or "[]")
        validated = self._validate_scope_or_raise(
            raw_target_scope=obj.target_scope,
            discovery_methods=methods,
            selected_ports=ports,
        )

        settings = get_settings()
        now = utc_now()
        obj.resolved_targets_json = json.dumps(validated.resolved_targets)
        obj.target_count = validated.target_count
        obj.authorization_confirmed = True
        obj.authorization_confirmed_at = now
        obj.status = "running"
        obj.started_at = now
        obj.completed_targets = 0
        obj.error_count = 0
        obj.updated_at = now
        self._session.commit()

        bound_factory = sessionmaker(
            bind=self._session.get_bind(),
            autoflush=False,
            autocommit=False,
            expire_on_commit=False,
            class_=Session,
        )

        try:
            self._executor.start_session(
                obj.id,
                max_active_sessions=settings.discovery_max_active_sessions,
                session_factory=bound_factory,
                run_inline=run_inline,
            )
        except ActiveDiscoveryLimitError as exc:
            obj.status = "draft"
            obj.started_at = None
            self._session.commit()
            raise InfraFlowError(
                str(exc),
                code="ACTIVE_DISCOVERY_LIMIT_REACHED",
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            ) from exc

        self._session.expire_all()
        return self.get_session(obj.id)

    def cancel_session(self, session_id: str) -> DiscoverySessionResponse:
        obj = self._load_session_or_404(session_id)
        if obj.status not in ("running", "pending"):
            raise InfraFlowError(
                f"Discovery session is '{obj.status}' and cannot be cancelled.",
                code="SESSION_NOT_CANCELLABLE",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        signalled = self._executor.cancel(obj.id)
        if not signalled:
            obj.status = "cancelled"
            obj.completed_at = utc_now()
            self._session.commit()
        self._session.expire_all()
        return self.get_session(obj.id)

    def list_session_hosts(
        self,
        session_id: str,
        *,
        availability: str | None = None,
        import_status: str | None = None,
        match_status: str | None = None,
        search: str | None = None,
        sort_by: str = "ip_address",
        sort_order: SortOrder = "asc",
        page: int = 1,
        page_size: int = 50,
    ) -> PaginatedDiscoveryHostsResponse:
        self._load_session_or_404(session_id)
        stmt = select(DiscoveryHost).where(DiscoveryHost.session_id == session_id)
        if availability and availability != "all":
            stmt = stmt.where(DiscoveryHost.host_availability == availability)
        if import_status and import_status != "all":
            stmt = stmt.where(DiscoveryHost.import_status == import_status)
        if match_status and match_status != "all":
            stmt = stmt.where(DiscoveryHost.match_status == match_status)
        if search and search.strip():
            stmt = stmt.where(DiscoveryHost.ip_address.ilike(f"%{search.strip()}%"))

        total = int(self._session.scalar(select(func.count()).select_from(stmt.subquery())) or 0)
        sort_cols = {
            "ip_address": DiscoveryHost.ip_address,
            "host_availability": DiscoveryHost.host_availability,
            "import_status": DiscoveryHost.import_status,
            "discovered_at": DiscoveryHost.discovered_at,
        }
        col = sort_cols.get(sort_by, DiscoveryHost.ip_address)
        order_fn = desc if sort_order == "desc" else asc

        items_stmt = (
            stmt.options(
                selectinload(DiscoveryHost.port_results),
                selectinload(DiscoveryHost.import_records).joinedload(
                    DiscoveryImportRecord.component
                ),
            )
            .order_by(order_fn(col), asc(DiscoveryHost.id))
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        hosts = list(self._session.scalars(items_stmt).unique().all())
        total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1

        return PaginatedDiscoveryHostsResponse(
            items=[self._host_to_response(h) for h in hosts],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    def get_host(self, host_id: str) -> DiscoveryHostResponse:
        host = self._load_host_or_404(host_id)
        return self._host_to_response(host)

    def list_host_port_results(self, host_id: str) -> list[DiscoveryPortResultResponse]:
        host = self._load_host_or_404(host_id)
        ordered = sorted(host.port_results, key=lambda p: (p.port, p.tested_at))
        return [DiscoveryPortResultResponse.model_validate(p) for p in ordered]

    def exclude_host(self, host_id: str) -> DiscoveryHostResponse:
        host = self._load_host_or_404(host_id)
        if host.import_status == "imported":
            raise InfraFlowError(
                "An already imported discovery host cannot be excluded.",
                code="HOST_ALREADY_IMPORTED",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        host.import_status = "excluded"
        self._session.commit()
        self._session.expire_all()
        return self.get_host(host_id)

    def import_host(
        self,
        host_id: str,
        payload: DiscoveryHostImportRequest,
    ) -> DiscoveryImportRecordResponse:
        try:
            record = self._import_single_host_in_tx(host_id, payload)
            self._session.commit()
            self._session.expire_all()
            return record
        except Exception:
            self._session.rollback()
            raise

    def bulk_import_hosts(
        self, payload: DiscoveryBulkImportRequest
    ) -> DiscoveryBulkImportResponse:
        records: list[DiscoveryImportRecordResponse] = []
        try:
            for item in payload.items:
                req = DiscoveryHostImportRequest(
                    action=item.action,
                    name=item.name,
                    component_type=item.component_type,
                    environment=item.environment,
                    zone_id=item.zone_id,
                    owner=item.owner,
                    description=item.description,
                    existing_component_id=item.existing_component_id,
                    add_ip_if_missing=item.add_ip_if_missing,
                )
                records.append(self._import_single_host_in_tx(item.host_id, req))
            self._session.commit()
            self._session.expire_all()
            return DiscoveryBulkImportResponse(imported_count=len(records), records=records)
        except Exception:
            self._session.rollback()
            raise

    def _import_single_host_in_tx(
        self,
        host_id: str,
        payload: DiscoveryHostImportRequest,
    ) -> DiscoveryImportRecordResponse:
        host = self._load_host_or_404(host_id)
        if host.import_status == "imported":
            raise InfraFlowError(
                f"Discovered host {host.ip_address} has already been imported.",
                code="HOST_ALREADY_IMPORTED",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        now = utc_now()

        if payload.action == "create":
            comp_name = (payload.name or f"HOST-{host.ip_address.replace(':', '-')}").strip()
            if payload.zone_id is not None:
                zone = self._session.get(Zone, payload.zone_id)
                if zone is None:
                    raise InfraFlowError(
                        "Selected zone was not found.",
                        code="ZONE_NOT_FOUND",
                        status_code=status.HTTP_404_NOT_FOUND,
                    )
                if zone.status != "active":
                    raise InfraFlowError(
                        "Cannot assign an archived zone to a newly imported component.",
                        code="ARCHIVED_ZONE_ASSIGNMENT",
                        status_code=status.HTTP_400_BAD_REQUEST,
                    )
                if (
                    zone.environment != "unspecified"
                    and payload.environment != "unspecified"
                    and zone.environment != payload.environment
                ):
                    raise InfraFlowError(
                        f"Component environment '{payload.environment}' must match Zone environment '{zone.environment}'.",
                        code="ZONE_ENVIRONMENT_MISMATCH",
                        status_code=status.HTTP_400_BAD_REQUEST,
                    )

            comp = InfrastructureComponent(
                id=str(uuid4()),
                name=comp_name,
                component_type=payload.component_type,
                environment=payload.environment,
                zone_id=payload.zone_id,
                owner=payload.owner.strip() if payload.owner else None,
                description=payload.description.strip() if payload.description else None,
                status="active",
                created_at=now,
                updated_at=now,
            )
            self._session.add(comp)
            self._session.flush()

            ip_row = ComponentIPAddress(
                id=str(uuid4()),
                component_id=comp.id,
                address=host.ip_address,
                address_type=host.address_type,
                label="Discovered",
                is_primary=True,
                created_at=now,
                updated_at=now,
            )
            self._session.add(ip_row)

            imp_rec = DiscoveryImportRecord(
                id=str(uuid4()),
                discovery_host_id=host.id,
                component_id=comp.id,
                import_action="created",
                imported_at=now,
            )
            self._session.add(imp_rec)
            host.inventory_match_id = comp.id
            host.match_status = "exact_ip_match"
            host.import_status = "imported"
            self._session.flush()

            return DiscoveryImportRecordResponse(
                id=imp_rec.id,
                discovery_host_id=host.id,
                component_id=comp.id,
                component_name=comp.name,
                import_action="created",
                imported_at=now,
            )

        # action == "link" (non-destructive: NEVER overwrites existing component attributes!)
        if not payload.existing_component_id:
            raise InfraFlowError(
                "existing_component_id is required when linking to an existing component.",
                code="COMPONENT_ID_REQUIRED",
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            )

        comp = self._session.scalars(
            select(InfrastructureComponent)
            .options(selectinload(InfrastructureComponent.ip_addresses))
            .where(InfrastructureComponent.id == payload.existing_component_id)
        ).first()
        if comp is None:
            raise InfraFlowError(
                "Target infrastructure component was not found.",
                code="COMPONENT_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        # Only add IP if user explicitly confirmed add_ip_if_missing AND IP is not already present
        if payload.add_ip_if_missing:
            already_has_ip = any(ip.address == host.ip_address for ip in comp.ip_addresses)
            if not already_has_ip:
                self._session.add(
                    ComponentIPAddress(
                        id=str(uuid4()),
                        component_id=comp.id,
                        address=host.ip_address,
                        address_type=host.address_type,
                        label="Discovered",
                        is_primary=len(comp.ip_addresses) == 0,
                        created_at=now,
                        updated_at=now,
                    )
                )

        imp_rec = DiscoveryImportRecord(
            id=str(uuid4()),
            discovery_host_id=host.id,
            component_id=comp.id,
            import_action="linked",
            imported_at=now,
        )
        self._session.add(imp_rec)
        host.inventory_match_id = comp.id
        host.import_status = "imported"
        self._session.flush()

        return DiscoveryImportRecordResponse(
            id=imp_rec.id,
            discovery_host_id=host.id,
            component_id=comp.id,
            component_name=comp.name,
            import_action="linked",
            imported_at=now,
        )

    def _validate_scope_or_raise(
        self,
        *,
        raw_target_scope: str,
        discovery_methods: list[str],
        selected_ports: list[int],
    ):
        settings = get_settings()
        try:
            return validate_discovery_scope(
                raw_target_scope=raw_target_scope,
                discovery_methods=discovery_methods,
                selected_ports=selected_ports,
                max_targets=settings.discovery_max_targets_per_session,
                max_ports=settings.discovery_max_ports_per_target,
                allow_public_ips=settings.discovery_allow_public_ips,
            )
        except DiscoveryScopeValidationError as exc:
            status_code = (
                status.HTTP_400_BAD_REQUEST
                if exc.code
                in (
                    "TARGET_SCOPE_LIMIT_EXCEEDED",
                    "PORT_LIMIT_EXCEEDED",
                    "PUBLIC_TARGET_PROHIBITED",
                    "PROHIBITED_TARGET_SCOPE",
                )
                else status.HTTP_422_UNPROCESSABLE_CONTENT
            )
            raise InfraFlowError(exc.message, code=exc.code, status_code=status_code) from exc

    def _load_session_or_404(self, session_id: str) -> DiscoverySession:
        obj = (
            self._session.scalars(
                select(DiscoverySession)
                .options(selectinload(DiscoverySession.hosts))
                .where(DiscoverySession.id == session_id)
            )
            .unique()
            .first()
        )
        if obj is None:
            raise InfraFlowError(
                "Discovery session was not found.",
                code="DISCOVERY_SESSION_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        return obj

    def _load_host_or_404(self, host_id: str) -> DiscoveryHost:
        host = (
            self._session.scalars(
                select(DiscoveryHost)
                .options(
                    selectinload(DiscoveryHost.port_results),
                    selectinload(DiscoveryHost.import_records).joinedload(
                        DiscoveryImportRecord.component
                    ),
                )
                .where(DiscoveryHost.id == host_id)
            )
            .unique()
            .first()
        )
        if host is None:
            raise InfraFlowError(
                "Discovered host record was not found.",
                code="DISCOVERY_HOST_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        return host

    def _host_to_response(self, host: DiscoveryHost) -> DiscoveryHostResponse:
        # Live lookup of existing components matching this IP address so user always sees current conflicts
        matching_comps = list(
            self._session.scalars(
                select(InfrastructureComponent)
                .join(
                    ComponentIPAddress,
                    ComponentIPAddress.component_id == InfrastructureComponent.id,
                )
                .where(ComponentIPAddress.address == host.ip_address)
                .distinct()
            ).all()
        )

        match_status = (
            "no_match"
            if len(matching_comps) == 0
            else "exact_ip_match"
            if len(matching_comps) == 1
            else "multiple_matches"
        )

        ordered_ports = sorted(host.port_results, key=lambda p: (p.port, p.tested_at))
        return DiscoveryHostResponse(
            id=host.id,
            session_id=host.session_id,
            ip_address=host.ip_address,
            address_type=host.address_type,  # type: ignore[arg-type]
            hostname=host.hostname,
            host_availability=host.host_availability,  # type: ignore[arg-type]
            inventory_match_id=host.inventory_match_id,
            match_status=match_status,  # type: ignore[arg-type]
            matched_components=[
                DiscoveryInventoryMatchSummary(
                    id=c.id,
                    name=c.name,
                    component_type=c.component_type,  # type: ignore[arg-type]
                    environment=c.environment,  # type: ignore[arg-type]
                    status=c.status,
                )
                for c in matching_comps
            ],
            import_status=host.import_status,  # type: ignore[arg-type]
            discovered_at=host.discovered_at,
            port_results=[DiscoveryPortResultResponse.model_validate(p) for p in ordered_ports],
            import_records=[
                DiscoveryImportRecordResponse(
                    id=ir.id,
                    discovery_host_id=ir.discovery_host_id,
                    component_id=ir.component_id,
                    component_name=ir.component.name if ir.component is not None else None,
                    import_action=ir.import_action,
                    imported_at=ir.imported_at,
                )
                for ir in host.import_records
            ],
        )
