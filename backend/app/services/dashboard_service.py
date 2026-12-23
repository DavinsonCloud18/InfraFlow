from __future__ import annotations

from collections import Counter

from sqlalchemy import desc, or_, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.models.component import ComponentIPAddress, InfrastructureComponent
from app.models.connection import Connection
from app.models.diagram import Diagram
from app.models.discovery import DiscoverySession
from app.models.network_test import NetworkTest
from app.models.zone import Zone
from app.repositories.network_test_repository import NetworkTestRepository
from app.schemas.dashboard import (
    AttentionItem,
    DashboardCounts,
    DashboardOverviewResponse,
    DistributionItem,
    GlobalSearchResponse,
    GlobalSearchResultItem,
    RecentActivityItem,
    RecentDiagramItem,
)
from app.services.network_test_service import _derive_connection_summary

_COMPONENT_TYPE_LABELS: dict[str, str] = {
    "physical_machine": "Physical Machine",
    "virtual_machine": "Virtual Machine",
    "application_server": "Application Server",
    "web_server": "Web Server",
    "database_server": "Database Server",
    "load_balancer": "Load Balancer",
    "firewall": "Firewall",
    "router": "Router",
    "switch": "Switch",
    "reverse_proxy": "Reverse Proxy",
    "cache_server": "Cache Server",
    "monitoring_server": "Monitoring Server",
    "external_service": "External Service",
    "custom": "Custom",
}

_ENVIRONMENT_LABELS: dict[str, str] = {
    "production": "Production",
    "preproduction": "PreProduction",
    "staging": "Staging",
    "uat": "UAT",
    "development": "Development",
    "testing": "Testing",
    "dr": "DR",
    "other": "Other",
    "unspecified": "Unspecified",
}


class DashboardService:
    """Authoritative read-only dashboard aggregations and unified global search."""

    def __init__(self, session: Session) -> None:
        self._session = session
        self._test_repo = NetworkTestRepository(session)

    def get_overview(self) -> DashboardOverviewResponse:
        # Batch load all core entities with selectinload to prevent N+1 queries
        components = list(
            self._session.scalars(
                select(InfrastructureComponent).options(
                    selectinload(InfrastructureComponent.ip_addresses),
                    joinedload(InfrastructureComponent.zone),
                )
            )
            .unique()
            .all()
        )
        zones = list(self._session.scalars(select(Zone)).all())
        connections = list(
            self._session.scalars(
                select(Connection).options(
                    joinedload(Connection.source_component),
                    joinedload(Connection.destination_component),
                    selectinload(Connection.ports),
                )
            )
            .unique()
            .all()
        )
        diagrams = list(
            self._session.scalars(
                select(Diagram)
                .options(
                    selectinload(Diagram.nodes),
                    selectinload(Diagram.edges),
                )
                .order_by(desc(Diagram.updated_at))
            )
            .unique()
            .all()
        )
        discovery_sessions = list(
            self._session.scalars(
                select(DiscoverySession)
                .options(selectinload(DiscoverySession.hosts))
                .order_by(desc(DiscoverySession.created_at))
            )
            .unique()
            .all()
        )
        discovery_awaiting_review = sum(
            1
            for sess in discovery_sessions
            for h in sess.hosts
            if h.import_status == "not_imported"
        )

        active_components = [c for c in components if c.status == "active"]
        archived_components = [c for c in components if c.status != "active"]
        active_zones = [z for z in zones if z.status == "active"]
        active_connections = [c for c in connections if c.status == "active"]

        # Authoritative aggregate testing status per active Connection (reusing Phase 4 logic in 1 batch query)
        active_conn_ids = [c.id for c in active_connections]
        tests_for_active = self._test_repo.list_for_connections(active_conn_ids)
        tests_by_conn: dict[str, list[NetworkTest]] = {cid: [] for cid in active_conn_ids}
        for rec in tests_for_active:
            if rec.connection_id in tests_by_conn:
                tests_by_conn[rec.connection_id].append(rec)

        verified_count = 0
        partial_count = 0
        failed_count = 0
        untested_count = 0
        error_count = 0
        indirect_only_count = 0

        failed_connections_list: list[Connection] = []
        untested_connections_list: list[Connection] = []

        for conn in active_connections:
            summary = _derive_connection_summary(conn, tests_by_conn.get(conn.id, []))
            if summary.overall_status == "all_verified":
                verified_count += 1
            elif summary.overall_status == "partially_verified":
                partial_count += 1
            elif summary.overall_status == "failed":
                failed_count += 1
                failed_connections_list.append(conn)
            elif summary.overall_status == "error_or_unknown":
                error_count += 1
            else:
                untested_count += 1
                untested_connections_list.append(conn)
                if summary.has_indirect_observations:
                    indirect_only_count += 1

        counts = DashboardCounts(
            total_components=len(components),
            active_components=len(active_components),
            archived_components=len(archived_components),
            total_zones=len(zones),
            active_zones=len(active_zones),
            total_connections=len(connections),
            active_connections=len(active_connections),
            verified_connections=verified_count,
            partially_verified_connections=partial_count,
            failed_connections=failed_count,
            untested_connections=untested_count,
            error_or_unknown_connections=error_count,
            indirect_only_connections=indirect_only_count,
            total_diagrams=len(diagrams),
            total_discovery_sessions=len(discovery_sessions),
            discovery_awaiting_review=discovery_awaiting_review,
        )

        # Distribution breakdowns across active components
        type_counter = Counter(c.component_type for c in active_components)
        components_by_type = [
            DistributionItem(
                key=ctype,
                label=_COMPONENT_TYPE_LABELS.get(ctype, ctype),
                count=cnt,
            )
            for ctype, cnt in sorted(type_counter.items(), key=lambda kv: (-kv[1], kv[0]))
        ]

        env_counter = Counter(c.environment for c in active_components)
        components_by_environment = [
            DistributionItem(
                key=env,
                label=_ENVIRONMENT_LABELS.get(env, env),
                count=cnt,
            )
            for env, cnt in sorted(env_counter.items(), key=lambda kv: (-kv[1], kv[0]))
        ]

        zone_map = {z.id: z for z in active_zones}
        zone_counter: Counter[str] = Counter()
        unassigned_zone_count = 0
        for comp in active_components:
            if comp.zone_id and comp.zone_id in zone_map:
                zone_counter[comp.zone_id] += 1
            else:
                unassigned_zone_count += 1

        components_by_zone: list[DistributionItem] = [
            DistributionItem(
                key=z.id,
                label=z.name,
                count=zone_counter.get(z.id, 0),
                color=z.color,
            )
            for z in sorted(active_zones, key=lambda z: (-zone_counter.get(z.id, 0), z.name.lower()))
        ]
        if unassigned_zone_count > 0 or not components_by_zone:
            components_by_zone.append(
                DistributionItem(
                    key="__unassigned__",
                    label="Unassigned",
                    count=unassigned_zone_count,
                    color="#94a3b8",
                )
            )

        # Recent Diagrams (top 6)
        recent_diagrams = [
            RecentDiagramItem(
                id=d.id,
                name=d.name,
                description=d.description,
                updated_at=d.updated_at,
                node_count=len(d.nodes),
                component_count=len({n.component_id for n in d.nodes if n.component_id}),
                edge_count=len(d.edges),
                connection_count=len({e.connection_id for e in d.edges if e.connection_id}),
            )
            for d in diagrams[:6]
        ]

        # Recent Activity (uses actual tested_at for NetworkTest — never updated_at!)
        activities: list[RecentActivityItem] = []

        recent_tests, _ = self._test_repo.list_paginated(
            sort_by="tested_at",
            sort_order="desc",
            page=1,
            page_size=8,
        )
        for t in recent_tests:
            target_label = (
                f"{t.connection.source_component.name} → {t.connection.destination_component.name}"
                if t.connection is not None
                else t.target_component.name
                if t.target_component is not None
                else t.destination_ip
            )
            port_part = f":{t.destination_port}" if t.destination_port is not None else ""
            activities.append(
                RecentActivityItem(
                    id=f"test-{t.id}",
                    activity_type="network_test",
                    entity_type="network_test",
                    entity_id=t.connection_id or t.target_component_id or t.id,
                    entity_name=target_label,
                    summary=(
                        f"{t.execution_method.upper()} {t.test_type.upper()}{port_part} "
                        f"from {t.execution_origin} ({t.result})"
                    ),
                    status=t.result,
                    timestamp=t.tested_at,
                )
            )

        for comp in sorted(components, key=lambda c: c.updated_at, reverse=True)[:5]:
            activities.append(
                RecentActivityItem(
                    id=f"comp-{comp.id}",
                    activity_type="component_updated",
                    entity_type="component",
                    entity_id=comp.id,
                    entity_name=comp.name,
                    summary=f"{_COMPONENT_TYPE_LABELS.get(comp.component_type, comp.component_type)} ({comp.status})",
                    status=comp.status,
                    timestamp=comp.updated_at,
                )
            )

        for conn in sorted(connections, key=lambda c: c.updated_at, reverse=True)[:5]:
            label = conn.name or f"{conn.source_component.name} → {conn.destination_component.name}"
            activities.append(
                RecentActivityItem(
                    id=f"conn-{conn.id}",
                    activity_type="connection_updated",
                    entity_type="connection",
                    entity_id=conn.id,
                    entity_name=label,
                    summary=f"{conn.source_component.name} → {conn.destination_component.name} ({len(conn.ports)} port{'s' if len(conn.ports) != 1 else ''})",
                    status=conn.status,
                    timestamp=conn.updated_at,
                )
            )

        for zone in sorted(zones, key=lambda z: z.updated_at, reverse=True)[:4]:
            activities.append(
                RecentActivityItem(
                    id=f"zone-{zone.id}",
                    activity_type="zone_updated",
                    entity_type="zone",
                    entity_id=zone.id,
                    entity_name=zone.name,
                    summary=f"Zone ({zone.zone_type}, {zone.status})",
                    status=zone.status,
                    timestamp=zone.updated_at,
                )
            )

        for diag in diagrams[:4]:
            activities.append(
                RecentActivityItem(
                    id=f"diag-{diag.id}",
                    activity_type="diagram_updated",
                    entity_type="diagram",
                    entity_id=diag.id,
                    entity_name=diag.name,
                    summary=f"Topology diagram ({len(diag.nodes)} nodes, {len(diag.edges)} edges)",
                    status="active",
                    timestamp=diag.updated_at,
                )
            )

        for sess in discovery_sessions[:4]:
            activities.append(
                RecentActivityItem(
                    id=f"disc-{sess.id}",
                    activity_type="discovery_session",
                    entity_type="discovery_session",
                    entity_id=sess.id,
                    entity_name=sess.name,
                    summary=f"Discovery ({sess.status}, {len(sess.hosts)} host{'s' if len(sess.hosts) != 1 else ''})",
                    status=sess.status,
                    timestamp=sess.completed_at or sess.started_at or sess.created_at,
                )
            )

        activities.sort(key=lambda a: a.timestamp, reverse=True)
        recent_activity = activities[:15]

        # Actionable Attention Items (informational reminders, never falsely labeling untested as failure)
        attention_items: list[AttentionItem] = []

        for conn in failed_connections_list[:5]:
            label = conn.name or f"{conn.source_component.name} → {conn.destination_component.name}"
            attention_items.append(
                AttentionItem(
                    id=f"attn-fail-{conn.id}",
                    category="failed_connection",
                    severity="error",
                    title=f"Failed connection test: {label}",
                    description="Latest applicable connectivity test failed. Review port results or re-verify.",
                    entity_type="connection",
                    entity_id=conn.id,
                )
            )

        for comp in active_components:
            if len(comp.ip_addresses) == 0:
                attention_items.append(
                    AttentionItem(
                        id=f"attn-noip-{comp.id}",
                        category="component_without_ip",
                        severity="warning",
                        title=f"Component without IP address: {comp.name}",
                        description="Add an IP address so this component can be targeted for connectivity verification.",
                        entity_type="component",
                        entity_id=comp.id,
                    )
                )
            if len(attention_items) >= 10:
                break

        for comp in active_components:
            if comp.zone_id is None:
                attention_items.append(
                    AttentionItem(
                        id=f"attn-nozone-{comp.id}",
                        category="component_without_zone",
                        severity="info",
                        title=f"Component unassigned to a Zone: {comp.name}",
                        description="Assign this component to an active Zone in Inventory if applicable.",
                        entity_type="component",
                        entity_id=comp.id,
                    )
                )
            if len(attention_items) >= 14:
                break

        for conn in untested_connections_list[:4]:
            label = conn.name or f"{conn.source_component.name} → {conn.destination_component.name}"
            attention_items.append(
                AttentionItem(
                    id=f"attn-untested-{conn.id}",
                    category="untested_connection",
                    severity="info",
                    title=f"Untested connection: {label}",
                    description="No direct applicable test has been recorded yet (informational — not a failure).",
                    entity_type="connection",
                    entity_id=conn.id,
                )
            )

        for diag in diagrams:
            linked_count = sum(1 for n in diag.nodes if n.component_id is not None)
            if linked_count == 0:
                attention_items.append(
                    AttentionItem(
                        id=f"attn-emptydiag-{diag.id}",
                        category="diagram_without_components",
                        severity="info",
                        title=f"Diagram has no linked inventory components: {diag.name}",
                        description="Add or link infrastructure components to connect this diagram to inventory.",
                        entity_type="diagram",
                        entity_id=diag.id,
                    )
                )
            if len(attention_items) >= 20:
                break

        for sess in discovery_sessions:
            pending_hosts = sum(1 for h in sess.hosts if h.import_status == "not_imported")
            if sess.status in ("completed", "completed_with_errors") and pending_hosts > 0:
                attention_items.append(
                    AttentionItem(
                        id=f"attn-disc-{sess.id}",
                        category="discovery_awaiting_review",
                        severity="info",
                        title=f"Discovery session awaiting review: {sess.name}",
                        description=f"{pending_hosts} discovered host(s) awaiting review or selective import.",
                        entity_type="discovery_session",
                        entity_id=sess.id,
                    )
                )
            if len(attention_items) >= 20:
                break

        return DashboardOverviewResponse(
            counts=counts,
            components_by_type=components_by_type,
            components_by_environment=components_by_environment,
            components_by_zone=components_by_zone,
            recent_activity=recent_activity,
            recent_diagrams=recent_diagrams,
            attention_items=attention_items[:20],
        )

    def global_search(
        self,
        *,
        query: str,
        include_archived: bool = False,
        limit: int = 20,
    ) -> GlobalSearchResponse:
        q = query.strip()
        if not q:
            return GlobalSearchResponse(query="", total=0, items=[])

        pattern = f"%{q}%"
        q_lower = q.lower()
        results: list[GlobalSearchResultItem] = []

        # 1. Components (by name, hostname, IP address)
        ip_subq = select(ComponentIPAddress.component_id).where(
            ComponentIPAddress.address.ilike(pattern)
        )
        comp_stmt = (
            select(InfrastructureComponent)
            .options(selectinload(InfrastructureComponent.ip_addresses))
            .where(
                or_(
                    InfrastructureComponent.name.ilike(pattern),
                    InfrastructureComponent.hostname.ilike(pattern),
                    InfrastructureComponent.id.in_(ip_subq),
                )
            )
            .order_by(InfrastructureComponent.name)
            .limit(limit)
        )
        if not include_archived:
            comp_stmt = comp_stmt.where(InfrastructureComponent.status == "active")

        for comp in self._session.scalars(comp_stmt).unique().all():
            matched_ip = next(
                (ip.address for ip in comp.ip_addresses if q_lower in ip.address.lower()),
                None,
            )
            matched_field = (
                f"IP: {matched_ip}"
                if matched_ip
                else f"Hostname: {comp.hostname}"
                if comp.hostname and q_lower in comp.hostname.lower()
                else "Name"
            )
            primary_ip = next((ip.address for ip in comp.ip_addresses if ip.is_primary), None)
            subtitle_parts = [
                _COMPONENT_TYPE_LABELS.get(comp.component_type, comp.component_type),
                primary_ip or comp.hostname,
            ]
            results.append(
                GlobalSearchResultItem(
                    id=comp.id,
                    entity_type="component",
                    title=comp.name,
                    subtitle=" • ".join(p for p in subtitle_parts if p),
                    status=comp.status,
                    matched_field=matched_field,
                )
            )

        # 2. Zones
        zone_stmt = (
            select(Zone)
            .where(or_(Zone.name.ilike(pattern), Zone.description.ilike(pattern)))
            .order_by(Zone.name)
            .limit(limit)
        )
        if not include_archived:
            zone_stmt = zone_stmt.where(Zone.status == "active")
        for zone in self._session.scalars(zone_stmt).all():
            results.append(
                GlobalSearchResultItem(
                    id=zone.id,
                    entity_type="zone",
                    title=zone.name,
                    subtitle=f"{zone.zone_type} • {_ENVIRONMENT_LABELS.get(zone.environment, zone.environment)}",
                    status=zone.status,
                    matched_field="Zone",
                )
            )

        # 3. Connections
        conn_stmt = (
            select(Connection)
            .options(
                joinedload(Connection.source_component),
                joinedload(Connection.destination_component),
                selectinload(Connection.ports),
            )
            .order_by(desc(Connection.updated_at))
        )
        if not include_archived:
            conn_stmt = conn_stmt.where(Connection.status == "active")

        for conn in self._session.scalars(conn_stmt).unique().all():
            ports_str = ", ".join(
                f"{p.protocol.upper()}:{p.port}" if p.port is not None else p.protocol.upper()
                for p in conn.ports
            )
            haystack = " ".join(
                part
                for part in (
                    conn.name,
                    conn.purpose,
                    conn.source_component.name,
                    conn.destination_component.name,
                    ports_str,
                )
                if part
            ).lower()
            if q_lower in haystack:
                title = (
                    conn.name
                    or f"{conn.source_component.name} → {conn.destination_component.name}"
                )
                results.append(
                    GlobalSearchResultItem(
                        id=conn.id,
                        entity_type="connection",
                        title=title,
                        subtitle=f"{conn.source_component.name} → {conn.destination_component.name}"
                        + (f" ({ports_str})" if ports_str else ""),
                        status=conn.status,
                        matched_field="Connection",
                    )
                )
                if len(results) >= limit * 2:
                    break

        # 4. Diagrams
        diag_stmt = (
            select(Diagram)
            .where(or_(Diagram.name.ilike(pattern), Diagram.description.ilike(pattern)))
            .order_by(desc(Diagram.updated_at))
            .limit(limit)
        )
        for diag in self._session.scalars(diag_stmt).all():
            results.append(
                GlobalSearchResultItem(
                    id=diag.id,
                    entity_type="diagram",
                    title=diag.name,
                    subtitle=diag.description or "Topology Diagram",
                    status="active",
                    matched_field="Diagram",
                )
            )

        # 5. Discovery Sessions
        disc_stmt = (
            select(DiscoverySession)
            .where(
                or_(
                    DiscoverySession.name.ilike(pattern),
                    DiscoverySession.target_scope.ilike(pattern),
                )
            )
            .order_by(desc(DiscoverySession.created_at))
            .limit(limit)
        )
        for sess in self._session.scalars(disc_stmt).all():
            results.append(
                GlobalSearchResultItem(
                    id=sess.id,
                    entity_type="discovery_session",
                    title=sess.name,
                    subtitle=f"{sess.status} • {sess.target_count} target(s)",
                    status=sess.status,
                    matched_field="Discovery Session",
                )
            )

        trimmed = results[:limit]
        return GlobalSearchResponse(query=q, total=len(results), items=trimmed)
