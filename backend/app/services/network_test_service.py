from __future__ import annotations

import logging
import math
import time
from datetime import datetime
from typing import Sequence
from uuid import uuid4

from fastapi import status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import InfraFlowError
from app.models.component import InfrastructureComponent
from app.models.connection import Connection, ConnectionPort
from app.models.network_test import NetworkTest, utc_now
from app.repositories.component_repository import ComponentRepository
from app.repositories.connection_repository import ConnectionRepository
from app.repositories.network_test_repository import NetworkTestRepository
from app.schemas.network_test import (
    CancelNetworkTestResponse,
    ComponentTestingHistoryResponse,
    ConnectionOverallTestStatus,
    ConnectionPortTestingSummary,
    ConnectionTestingSummaryResponse,
    LocalNetworkTestRequest,
    NetworkTestResponse,
    NetworkTestSortBy,
    NetworkTestingDefaultsResponse,
    NetworkTestingOverviewResponse,
    PaginatedNetworkTestsResponse,
    PamNetworkTestRequest,
    PortTestStatus,
    ServerIcmpStatus,
    SortOrder,
    TestApplicability,
)
from app.services.component_service import get_primary_ip_address
from app.services.network_testing.execution_manager import (
    ConcurrencyLimitError,
    NetworkTestExecutionManager,
    execution_manager as default_execution_manager,
)
from app.services.network_testing.icmp_service import run_icmp_ping
from app.services.network_testing.result_classifier import TargetValidationError, validate_target_ip
from app.services.network_testing.tcp_service import run_tcp_connect

logger = logging.getLogger("infraflow.network_testing")

_UNKNOWN_ORIGIN_TOKENS = frozenset(
    {"unknown", "unidentified", "unspecified", "n/a", "none", "other"}
)


def _to_response(record: NetworkTest) -> NetworkTestResponse:
    conn = record.connection
    return NetworkTestResponse(
        id=record.id,
        test_type=record.test_type,  # type: ignore[arg-type]
        execution_method=record.execution_method,  # type: ignore[arg-type]
        execution_origin=record.execution_origin,
        execution_component_id=record.execution_component_id,
        execution_component_name=(
            record.execution_component.name if record.execution_component is not None else None
        ),
        target_component_id=record.target_component_id,
        target_component_name=(
            record.target_component.name if record.target_component is not None else None
        ),
        connection_id=record.connection_id,
        connection_name=conn.name if conn is not None else None,
        connection_source_name=(
            conn.source_component.name
            if conn is not None and conn.source_component is not None
            else None
        ),
        connection_destination_name=(
            conn.destination_component.name
            if conn is not None and conn.destination_component is not None
            else None
        ),
        connection_port_id=record.connection_port_id,
        applicability=record.applicability,  # type: ignore[arg-type]
        source_ip_snapshot=record.source_ip_snapshot,
        destination_ip=record.destination_ip,
        protocol=record.protocol,  # type: ignore[arg-type]
        destination_port=record.destination_port,
        result=record.result,  # type: ignore[arg-type]
        response_time_ms=record.response_time_ms,
        packet_loss_percent=record.packet_loss_percent,
        attempts=record.attempts,
        error_code=record.error_code,
        error_message=record.error_message,
        notes=record.notes,
        tested_at=record.tested_at,
        created_at=record.created_at,
        updated_at=record.updated_at,
    )


def _port_status_from_test(latest_direct: NetworkTest | None) -> PortTestStatus:
    if latest_direct is None:
        return "untested"
    if latest_direct.result == "success":
        return "verified"
    if latest_direct.result == "failed":
        return "failed"
    if latest_direct.result == "error":
        return "error"
    return "unknown"


def _derive_connection_summary(
    conn: Connection,
    tests: list[NetworkTest],
) -> ConnectionTestingSummaryResponse:
    """Compute per-port and overall Connection status strictly from applicable (direct) tests."""
    sorted_ports = sorted(
        conn.ports,
        key=lambda p: (p.protocol, p.port if p.port is not None else -1, p.id),
    )

    # Filter out cancelled tests when deriving connectivity status (Phase 4 Section 8.3)
    non_cancelled = [t for t in tests if t.result != "cancelled"]
    direct_tests = [t for t in non_cancelled if t.applicability == "direct"]
    indirect_tests = [t for t in non_cancelled if t.applicability in ("indirect", "unknown")]

    port_summaries: list[ConnectionPortTestingSummary] = []
    for port in sorted_ports:
        def _matches_port(t: NetworkTest, p: ConnectionPort = port) -> bool:
            if t.connection_port_id == p.id:
                return True
            # Match ICMP tests on the connection when port row is ICMP and connection_port_id was omitted
            if p.protocol == "icmp" and t.test_type == "icmp" and t.connection_port_id is None:
                return True
            return False

        latest_direct_for_port = next((t for t in direct_tests if _matches_port(t)), None)
        latest_indirect_for_port = next((t for t in indirect_tests if _matches_port(t)), None)

        port_summaries.append(
            ConnectionPortTestingSummary(
                connection_port_id=port.id,
                protocol=port.protocol,
                port=port.port,
                description=port.description,
                status=_port_status_from_test(latest_direct_for_port),
                latest_applicable_test=(
                    _to_response(latest_direct_for_port) if latest_direct_for_port else None
                ),
                has_indirect_observations=latest_indirect_for_port is not None,
                latest_indirect_test=(
                    _to_response(latest_indirect_for_port) if latest_indirect_for_port else None
                ),
            )
        )

    # Derive overall status across testable ports (TCP / ICMP)
    testable_summaries = [ps for ps in port_summaries if ps.protocol in ("tcp", "icmp")]
    verified_count = sum(1 for ps in testable_summaries if ps.status == "verified")
    failed_count = sum(1 for ps in testable_summaries if ps.status == "failed")
    error_count = sum(1 for ps in testable_summaries if ps.status in ("error", "unknown"))

    overall: ConnectionOverallTestStatus
    if not testable_summaries:
        # Fallback if a connection has no TCP/ICMP port rows yet (e.g., UDP-only)
        overall = "untested"
    elif verified_count == len(testable_summaries):
        overall = "all_verified"
    elif failed_count > 0:
        overall = "failed"
    elif error_count > 0:
        overall = "error_or_unknown"
    elif verified_count > 0:
        overall = "partially_verified"
    else:
        overall = "untested"

    latest_direct_overall = direct_tests[0] if direct_tests else None
    latest_indirect_overall = indirect_tests[0] if indirect_tests else None

    return ConnectionTestingSummaryResponse(
        connection_id=conn.id,
        overall_status=overall,
        has_indirect_observations=latest_indirect_overall is not None,
        latest_applicable_test=(
            _to_response(latest_direct_overall) if latest_direct_overall else None
        ),
        latest_indirect_test=(
            _to_response(latest_indirect_overall) if latest_indirect_overall else None
        ),
        ports=port_summaries,
    )


class NetworkTestService:
    """Authoritative orchestration for Local execution, PAM recording, history, and derived status."""

    def __init__(
        self,
        session: Session,
        *,
        exec_manager: NetworkTestExecutionManager | None = None,
    ) -> None:
        self._session = session
        self._repo = NetworkTestRepository(session)
        self._component_repo = ComponentRepository(session)
        self._connection_repo = ConnectionRepository(session)
        self._exec_manager = exec_manager or default_execution_manager

    def execute_local_test(self, payload: LocalNetworkTestRequest) -> NetworkTestResponse:
        settings = get_settings()

        # 1. Validate IP address and network scope policy
        try:
            parsed_ip = validate_target_ip(
                payload.destination_ip,
                allow_public_ips=settings.network_test_allow_public_ips,
            )
        except TargetValidationError as exc:
            status_code = (
                status.HTTP_400_BAD_REQUEST
                if exc.code == "PUBLIC_TARGET_PROHIBITED"
                else status.HTTP_422_UNPROCESSABLE_CONTENT
            )
            raise InfraFlowError(exc.message, code=exc.code, status_code=status_code) from exc

        normalized_ip = str(parsed_ip)

        # 2. Validate referenced Connection, ConnectionPort, and Target Component
        conn, port_obj, resolved_port, resolved_target_component_id = (
            self._validate_and_resolve_references(
                test_type=payload.test_type,
                connection_id=payload.connection_id,
                connection_port_id=payload.connection_port_id,
                destination_port=payload.destination_port,
                target_component_id=payload.target_component_id,
            )
        )

        # 3. Server-side Execution Origin & Applicability enforcement (Phase 4 Section 2 & 10.1)
        # Local tests always run from the InfraFlow backend host and MUST NOT be declared Direct by frontend.
        local_origin = settings.network_test_local_origin
        applicability: TestApplicability | None = "indirect" if conn is not None else None

        test_id = payload.client_test_id or str(uuid4())
        # Prevent colliding with an already persisted ID
        if self._repo.get_by_id(test_id) is not None:
            test_id = str(uuid4())

        # 4. Acquire bounded concurrency slot
        try:
            handle = self._exec_manager.acquire(
                test_id,
                max_concurrency=settings.network_test_max_concurrency,
            )
        except ConcurrencyLimitError as exc:
            raise InfraFlowError(
                str(exc),
                code="CONCURRENCY_LIMIT_REACHED",
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            ) from exc

        started_at = utc_now()
        perf_start = time.perf_counter()

        logger.info(
            "Starting local network test id=%s type=%s target=%s port=%s origin=%s",
            test_id,
            payload.test_type,
            normalized_ip,
            resolved_port,
            local_origin,
        )

        try:
            if payload.test_type == "icmp":
                attempts = payload.attempts or settings.network_test_icmp_attempts
                per_attempt_timeout = min(
                    payload.timeout_seconds or settings.network_test_icmp_timeout_seconds,
                    settings.network_test_max_timeout_seconds,
                )
                outcome = run_icmp_ping(
                    normalized_ip,
                    attempts=attempts,
                    timeout_per_attempt_seconds=per_attempt_timeout,
                    max_duration_seconds=settings.network_test_max_duration_seconds,
                    allow_public_ips=settings.network_test_allow_public_ips,
                    handle=handle,
                )
            else:
                assert resolved_port is not None
                tcp_timeout = min(
                    payload.timeout_seconds or settings.network_test_tcp_timeout_seconds,
                    settings.network_test_max_timeout_seconds,
                )
                outcome = run_tcp_connect(
                    normalized_ip,
                    resolved_port,
                    timeout_seconds=tcp_timeout,
                    allow_public_ips=settings.network_test_allow_public_ips,
                    handle=handle,
                )
        finally:
            self._exec_manager.release(test_id)

        duration_ms = round((time.perf_counter() - perf_start) * 1000.0, 2)
        logger.info(
            "Completed local network test id=%s type=%s method=local target=%s port=%s result=%s duration_ms=%.2f",
            test_id,
            payload.test_type,
            normalized_ip,
            resolved_port,
            outcome.result,
            duration_ms,
        )

        now = utc_now()
        record = NetworkTest(
            id=test_id,
            test_type=payload.test_type,
            execution_method="local",
            execution_origin=local_origin,
            execution_component_id=None,
            target_component_id=resolved_target_component_id,
            connection_id=conn.id if conn is not None else None,
            connection_port_id=port_obj.id if port_obj is not None else None,
            applicability=applicability,
            source_ip_snapshot=None,
            destination_ip=normalized_ip,
            protocol=payload.test_type,
            destination_port=resolved_port,
            result=outcome.result,
            response_time_ms=outcome.response_time_ms,
            packet_loss_percent=outcome.packet_loss_percent,
            attempts=outcome.attempts,
            error_code=outcome.error_code,
            error_message=outcome.error_message,
            notes=payload.notes,
            tested_at=started_at,
            created_at=now,
            updated_at=now,
        )

        self._repo.create(record)
        self._session.commit()
        self._session.expire_all()
        loaded = self._repo.get_by_id(record.id)
        assert loaded is not None
        return _to_response(loaded)

    def cancel_local_test(self, test_id: str) -> CancelNetworkTestResponse:
        cancelled = self._exec_manager.cancel(test_id)
        if cancelled:
            logger.info("Cancellation requested for running local network test id=%s", test_id)
        return CancelNetworkTestResponse(test_id=test_id, cancelled=cancelled)

    def record_pam_test(self, payload: PamNetworkTestRequest) -> NetworkTestResponse:
        # 1. Validate IP format (PAM is externally executed, never sends local traffic)
        try:
            parsed_ip = validate_target_ip(payload.destination_ip, allow_public_ips=True)
        except TargetValidationError as exc:
            raise InfraFlowError(
                exc.message,
                code=exc.code,
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            ) from exc

        normalized_ip = str(parsed_ip)

        # 2. Validate Connection, ConnectionPort, Target Component, and Execution Component
        conn, port_obj, resolved_port, resolved_target_component_id = (
            self._validate_and_resolve_references(
                test_type=payload.test_type,
                connection_id=payload.connection_id,
                connection_port_id=payload.connection_port_id,
                destination_port=payload.destination_port,
                target_component_id=payload.target_component_id,
            )
        )

        exec_comp: InfrastructureComponent | None = None
        if payload.execution_component_id is not None:
            exec_comp = self._component_repo.get_by_id(payload.execution_component_id)
            if exec_comp is None:
                raise InfraFlowError(
                    "Referenced execution component was not found.",
                    code="COMPONENT_NOT_FOUND",
                    status_code=status.HTTP_404_NOT_FOUND,
                )

        # 3. Compute applicability and source_ip_snapshot server-side
        applicability: TestApplicability | None = None
        source_ip_snapshot: str | None = (
            get_primary_ip_address(exec_comp) if exec_comp is not None else None
        )

        if conn is not None:
            applicability, inferred_source_ip = self._determine_pam_applicability(
                conn=conn,
                execution_component=exec_comp,
                execution_origin=payload.execution_origin,
            )
            if source_ip_snapshot is None:
                source_ip_snapshot = inferred_source_ip

        now = utc_now()
        record = NetworkTest(
            id=str(uuid4()),
            test_type=payload.test_type,
            execution_method="pam",
            execution_origin=payload.execution_origin,
            execution_component_id=exec_comp.id if exec_comp is not None else None,
            target_component_id=resolved_target_component_id,
            connection_id=conn.id if conn is not None else None,
            connection_port_id=port_obj.id if port_obj is not None else None,
            applicability=applicability,
            source_ip_snapshot=source_ip_snapshot,
            destination_ip=normalized_ip,
            protocol=payload.test_type,
            destination_port=resolved_port,
            result=payload.result,
            response_time_ms=payload.response_time_ms,
            packet_loss_percent=payload.packet_loss_percent,
            attempts=None,
            error_code="PAM_FAILED" if payload.result == "failed" else None,
            error_message=(
                "Manually recorded as Failed from external PAM execution."
                if payload.result == "failed"
                else None
            ),
            notes=payload.notes,
            tested_at=payload.tested_at,
            created_at=now,
            updated_at=now,
        )

        self._repo.create(record)
        self._session.commit()
        self._session.expire_all()
        loaded = self._repo.get_by_id(record.id)
        assert loaded is not None

        logger.info(
            "Recorded manual PAM network test id=%s type=%s target=%s port=%s origin=%s applicability=%s result=%s",
            loaded.id,
            loaded.test_type,
            loaded.destination_ip,
            loaded.destination_port,
            loaded.execution_origin,
            loaded.applicability,
            loaded.result,
        )
        return _to_response(loaded)

    def get_test(self, test_id: str) -> NetworkTestResponse:
        record = self._repo.get_by_id(test_id)
        if record is None:
            raise InfraFlowError(
                "Network test record was not found.",
                code="NETWORK_TEST_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        return _to_response(record)

    def list_tests(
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
    ) -> PaginatedNetworkTestsResponse:
        items, total = self._repo.list_paginated(
            environment=environment,
            component_id=component_id,
            connection_id=connection_id,
            test_type=test_type,
            execution_method=execution_method,
            result=result,
            applicability=applicability,
            date_from=date_from,
            date_to=date_to,
            search=search,
            sort_by=sort_by,
            sort_order=sort_order,
            page=page,
            page_size=page_size,
        )
        total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1
        return PaginatedNetworkTestsResponse(
            items=[_to_response(item) for item in items],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    def get_overview(self) -> NetworkTestingOverviewResponse:
        settings = get_settings()
        counts = self._repo.count_by_result()
        active_conn_ids = self._repo.list_active_connection_ids()
        directly_tested_ids = self._repo.list_directly_tested_active_connection_ids()
        untested_active = sum(1 for cid in active_conn_ids if cid not in directly_tested_ids)

        return NetworkTestingOverviewResponse(
            total_tests=sum(counts.values()),
            successful_tests=counts.get("success", 0),
            failed_tests=counts.get("failed", 0),
            error_tests=counts.get("error", 0),
            cancelled_tests=counts.get("cancelled", 0),
            untested_active_connections=untested_active,
            defaults=NetworkTestingDefaultsResponse(
                local_origin=settings.network_test_local_origin,
                icmp_attempts=settings.network_test_icmp_attempts,
                icmp_timeout_seconds=settings.network_test_icmp_timeout_seconds,
                tcp_timeout_seconds=settings.network_test_tcp_timeout_seconds,
                max_duration_seconds=settings.network_test_max_duration_seconds,
                max_concurrency=settings.network_test_max_concurrency,
                allow_public_ips=settings.network_test_allow_public_ips,
            ),
        )

    def list_component_tests(
        self,
        component_id: str,
        *,
        page: int = 1,
        page_size: int = 20,
    ) -> ComponentTestingHistoryResponse:
        comp = self._component_repo.get_by_id(component_id)
        if comp is None:
            raise InfraFlowError(
                "Infrastructure component was not found.",
                code="COMPONENT_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        summary_records = self._repo.list_for_component_summary(component_id)
        non_cancelled = [r for r in summary_records if r.result != "cancelled"]

        latest_icmp = next((r for r in non_cancelled if r.test_type == "icmp"), None)
        icmp_status: ServerIcmpStatus
        if latest_icmp is None:
            icmp_status = "not_tested"
        elif latest_icmp.result == "success":
            icmp_status = "icmp_responding"
        elif latest_icmp.result == "failed":
            icmp_status = "no_icmp_response"
        else:
            icmp_status = "not_tested"

        # Deduplicate latest relevant TCP observation per (destination_ip, destination_port)
        seen_tcp_targets: set[tuple[str, int | None]] = set()
        latest_tcp: list[NetworkTestResponse] = []
        for rec in non_cancelled:
            if rec.test_type != "tcp":
                continue
            key = (rec.destination_ip, rec.destination_port)
            if key in seen_tcp_targets:
                continue
            seen_tcp_targets.add(key)
            latest_tcp.append(_to_response(rec))
            if len(latest_tcp) >= 10:
                break

        items, total = self._repo.list_paginated(
            component_id=component_id,
            page=page,
            page_size=page_size,
        )
        total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1

        return ComponentTestingHistoryResponse(
            component_id=component_id,
            icmp_status=icmp_status,
            latest_icmp_test=_to_response(latest_icmp) if latest_icmp is not None else None,
            latest_tcp_tests=latest_tcp,
            items=[_to_response(item) for item in items],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    def list_connection_tests(
        self,
        connection_id: str,
        *,
        page: int = 1,
        page_size: int = 20,
    ) -> PaginatedNetworkTestsResponse:
        conn = self._connection_repo.get_by_id(connection_id)
        if conn is None:
            raise InfraFlowError(
                "Connection was not found.",
                code="CONNECTION_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        return self.list_tests(connection_id=connection_id, page=page, page_size=page_size)

    def get_connection_testing_summary(
        self,
        connection_id: str,
    ) -> ConnectionTestingSummaryResponse:
        conn = self._connection_repo.get_by_id(connection_id)
        if conn is None:
            raise InfraFlowError(
                "Connection was not found.",
                code="CONNECTION_NOT_FOUND",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        tests = self._repo.list_for_connections([connection_id])
        return _derive_connection_summary(conn, tests)

    def get_connections_testing_summaries(
        self,
        connection_ids: Sequence[str],
    ) -> dict[str, ConnectionTestingSummaryResponse]:
        unique_ids = list(dict.fromkeys(cid for cid in connection_ids if cid))
        if not unique_ids:
            return {}
        tests = self._repo.list_for_connections(unique_ids)
        tests_by_conn: dict[str, list[NetworkTest]] = {cid: [] for cid in unique_ids}
        for rec in tests:
            if rec.connection_id in tests_by_conn:
                tests_by_conn[rec.connection_id].append(rec)

        summaries: dict[str, ConnectionTestingSummaryResponse] = {}
        for cid in unique_ids:
            conn = self._connection_repo.get_by_id(cid)
            if conn is None:
                continue
            summaries[cid] = _derive_connection_summary(conn, tests_by_conn.get(cid, []))
        return summaries

    def _validate_and_resolve_references(
        self,
        *,
        test_type: str,
        connection_id: str | None,
        connection_port_id: str | None,
        destination_port: int | None,
        target_component_id: str | None,
    ) -> tuple[Connection | None, ConnectionPort | None, int | None, str | None]:
        conn: Connection | None = None
        port_obj: ConnectionPort | None = None
        resolved_port: int | None = destination_port if test_type == "tcp" else None
        resolved_target_component_id = target_component_id

        if connection_id is not None:
            conn = self._connection_repo.get_by_id(connection_id)
            if conn is None:
                raise InfraFlowError(
                    "Referenced connection was not found.",
                    code="CONNECTION_NOT_FOUND",
                    status_code=status.HTTP_404_NOT_FOUND,
                )
            if resolved_target_component_id is None:
                resolved_target_component_id = conn.destination_component_id

            if connection_port_id is not None:
                port_obj = next((p for p in conn.ports if p.id == connection_port_id), None)
                if port_obj is None:
                    raise InfraFlowError(
                        "The selected ConnectionPort does not belong to the specified Connection.",
                        code="INVALID_CONNECTION_PORT",
                        status_code=status.HTTP_400_BAD_REQUEST,
                    )
                if test_type == "tcp":
                    if port_obj.protocol != "tcp" or port_obj.port is None:
                        raise InfraFlowError(
                            "TCP tests require a TCP ConnectionPort with a defined port number.",
                            code="INVALID_PORT_PROTOCOL",
                            status_code=status.HTTP_400_BAD_REQUEST,
                        )
                    if destination_port is not None and destination_port != port_obj.port:
                        raise InfraFlowError(
                            f"Destination port ({destination_port}) does not match ConnectionPort ({port_obj.port}).",
                            code="PORT_MISMATCH",
                            status_code=status.HTTP_400_BAD_REQUEST,
                        )
                    resolved_port = port_obj.port
                elif test_type == "icmp":
                    if port_obj.protocol != "icmp":
                        raise InfraFlowError(
                            "ICMP tests cannot reference a non-ICMP ConnectionPort.",
                            code="INVALID_PORT_PROTOCOL",
                            status_code=status.HTTP_400_BAD_REQUEST,
                        )
            elif test_type == "tcp":
                raise InfraFlowError(
                    "TCP tests associated with a Connection must select a documented TCP ConnectionPort.",
                    code="CONNECTION_PORT_REQUIRED",
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                )
        elif connection_port_id is not None:
            raise InfraFlowError(
                "connection_port_id cannot be specified without connection_id.",
                code="INVALID_CONNECTION_PORT",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        if resolved_target_component_id is not None:
            target_comp = self._component_repo.get_by_id(resolved_target_component_id)
            if target_comp is None:
                raise InfraFlowError(
                    "Referenced target component was not found.",
                    code="COMPONENT_NOT_FOUND",
                    status_code=status.HTTP_404_NOT_FOUND,
                )

        if test_type == "tcp" and resolved_port is None:
            raise InfraFlowError(
                "TCP tests require a valid destination port between 1 and 65535.",
                code="INVALID_PORT",
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            )

        return conn, port_obj, resolved_port, resolved_target_component_id

    def _determine_pam_applicability(
        self,
        *,
        conn: Connection,
        execution_component: InfrastructureComponent | None,
        execution_origin: str,
    ) -> tuple[TestApplicability, str | None]:
        """Determine Direct / Indirect / Unknown applicability for a PAM test on a Connection."""
        if execution_component is not None:
            if execution_component.id == conn.source_component_id:
                return "direct", get_primary_ip_address(execution_component)
            return "indirect", get_primary_ip_address(execution_component)

        origin_lower = execution_origin.strip().lower()
        if not origin_lower or origin_lower in _UNKNOWN_ORIGIN_TOKENS:
            return "unknown", None

        src = conn.source_component
        if origin_lower == src.name.strip().lower() or (
            src.hostname and origin_lower == src.hostname.strip().lower()
        ):
            return "direct", get_primary_ip_address(src)

        dst = conn.destination_component
        settings = get_settings()
        if (
            origin_lower == dst.name.strip().lower()
            or (dst.hostname and origin_lower == dst.hostname.strip().lower())
            or origin_lower == settings.network_test_local_origin.strip().lower()
        ):
            return "indirect", None

        # Check if the execution origin matches another known InfrastructureComponent in inventory
        other_match = self._session.scalars(
            select(InfrastructureComponent).where(
                or_(
                    func.lower(InfrastructureComponent.name) == origin_lower,
                    func.lower(InfrastructureComponent.hostname) == origin_lower,
                )
            )
        ).first()
        if other_match is not None:
            return "indirect", get_primary_ip_address(other_match)

        # Unrecognized origin must never be assumed Direct
        return "unknown", None
