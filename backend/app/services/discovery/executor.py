from __future__ import annotations

import ipaddress
import json
import logging
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Callable
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.component import ComponentIPAddress, InfrastructureComponent
from app.models.discovery import (
    DiscoveryHost,
    DiscoveryPortResult,
    DiscoverySession,
    utc_now,
)
from app.services.network_testing.execution_manager import ActiveTestHandle
from app.services.network_testing.icmp_service import run_icmp_ping
from app.services.network_testing.tcp_service import run_tcp_connect

logger = logging.getLogger("infraflow.discovery")


class ActiveDiscoveryLimitError(RuntimeError):
    """Raised when the maximum number of concurrent discovery sessions is reached."""


def _classify_icmp_for_discovery(outcome_result: str) -> str:
    if outcome_result == "success":
        return "responsive"
    if outcome_result == "failed":
        return "no_response"
    return "error"


def _classify_tcp_for_discovery(outcome_result: str, error_code: str | None) -> str:
    if outcome_result == "success":
        return "open"
    if outcome_result == "failed":
        if error_code == "CONNECTION_REFUSED":
            return "closed"
        return "filtered_no_response"
    return "error"


class DiscoveryExecutionCoordinator:
    """Runs bounded on-demand discovery sessions in background worker threads with safe cancellation."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._active_cancels: dict[str, threading.Event] = {}

    def active_session_count(self) -> int:
        with self._lock:
            return len(self._active_cancels)

    def is_running(self, session_id: str) -> bool:
        with self._lock:
            return session_id in self._active_cancels

    def cancel(self, session_id: str) -> bool:
        with self._lock:
            ev = self._active_cancels.get(session_id)
        if ev is None:
            return False
        ev.set()
        return True

    def start_session(
        self,
        session_id: str,
        *,
        max_active_sessions: int,
        session_factory: Callable[[], Session],
        run_inline: bool = False,
    ) -> None:
        with self._lock:
            if session_id in self._active_cancels:
                raise ActiveDiscoveryLimitError("This discovery session is already running.")
            if len(self._active_cancels) >= max_active_sessions:
                raise ActiveDiscoveryLimitError(
                    f"Maximum active discovery sessions ({max_active_sessions}) reached. Wait for a running session to complete."
                )
            cancel_event = threading.Event()
            self._active_cancels[session_id] = cancel_event

        if run_inline:
            self._run_session_worker(session_id, cancel_event, session_factory)
            return

        worker = threading.Thread(
            target=self._run_session_worker,
            args=(session_id, cancel_event, session_factory),
            name=f"discovery-{session_id[:8]}",
            daemon=True,
        )
        worker.start()

    def _run_session_worker(
        self,
        session_id: str,
        cancel_event: threading.Event,
        session_factory: Callable[[], Session],
    ) -> None:
        settings = get_settings()
        start_perf = time.perf_counter()
        deadline = start_perf + settings.discovery_max_session_duration_seconds

        try:
            with session_factory() as db:
                session_obj = db.get(DiscoverySession, session_id)
                if session_obj is None:
                    return
                targets: list[str] = json.loads(session_obj.resolved_targets_json or "[]")
                methods: list[str] = json.loads(session_obj.discovery_methods_json or '["icmp"]')
                ports: list[int] = json.loads(session_obj.selected_ports_json or "[]")

            def _probe_single_target(ip_str: str) -> dict | None:
                if cancel_event.is_set() or time.perf_counter() >= deadline:
                    return None

                parsed = ipaddress.ip_address(ip_str)
                addr_type = "ipv6" if parsed.version == 6 else "ipv4"
                handle = ActiveTestHandle(test_id=f"disc-{session_id}-{ip_str}")
                if cancel_event.is_set():
                    handle.cancel()
                    return None

                host_availability = "not_tested"
                had_error = False

                if "icmp" in methods:
                    if cancel_event.is_set() or time.perf_counter() >= deadline:
                        return None
                    icmp_outcome = run_icmp_ping(
                        ip_str,
                        attempts=1,
                        timeout_per_attempt_seconds=settings.discovery_per_operation_timeout_seconds,
                        max_duration_seconds=max(2.0, settings.discovery_per_operation_timeout_seconds * 2),
                        allow_public_ips=settings.discovery_allow_public_ips,
                        handle=handle,
                    )
                    if icmp_outcome.result == "cancelled" or cancel_event.is_set():
                        return None
                    host_availability = _classify_icmp_for_discovery(icmp_outcome.result)
                    if host_availability == "error":
                        had_error = True

                port_observations: list[dict] = []
                if "tcp" in methods and ports:
                    for port in ports:
                        if cancel_event.is_set() or time.perf_counter() >= deadline:
                            return None
                        tcp_outcome = run_tcp_connect(
                            ip_str,
                            port,
                            timeout_seconds=settings.discovery_per_operation_timeout_seconds,
                            allow_public_ips=settings.discovery_allow_public_ips,
                            handle=handle,
                        )
                        if tcp_outcome.result == "cancelled" or cancel_event.is_set():
                            return None
                        classified = _classify_tcp_for_discovery(
                            tcp_outcome.result, tcp_outcome.error_code
                        )
                        if classified == "error":
                            had_error = True
                        port_observations.append(
                            {
                                "port": port,
                                "result": classified,
                                "response_time_ms": tcp_outcome.response_time_ms,
                                "error_code": tcp_outcome.error_code,
                                "tested_at": utc_now(),
                            }
                        )

                return {
                    "ip_address": ip_str,
                    "address_type": addr_type,
                    "host_availability": host_availability,
                    "port_observations": port_observations,
                    "had_error": had_error,
                    "discovered_at": utc_now(),
                }

            completed = 0
            errors = 0

            with ThreadPoolExecutor(max_workers=settings.discovery_max_concurrency) as pool:
                future_map = {pool.submit(_probe_single_target, ip): ip for ip in targets}
                for fut in as_completed(future_map):
                    if cancel_event.is_set():
                        break
                    try:
                        obs = fut.result()
                    except Exception:  # noqa: BLE001
                        errors += 1
                        continue
                    if obs is None:
                        continue

                    if obs["had_error"]:
                        errors += 1
                    completed += 1

                    # Persist each finished target observation immediately so progress updates live
                    with session_factory() as db:
                        match_ids = list(
                            db.scalars(
                                select(ComponentIPAddress.component_id)
                                .join(
                                    InfrastructureComponent,
                                    ComponentIPAddress.component_id == InfrastructureComponent.id,
                                )
                                .where(ComponentIPAddress.address == obs["ip_address"])
                                .distinct()
                            ).all()
                        )
                        if len(match_ids) == 0:
                            match_status = "no_match"
                            inv_match_id = None
                        elif len(match_ids) == 1:
                            match_status = "exact_ip_match"
                            inv_match_id = match_ids[0]
                        else:
                            match_status = "multiple_matches"
                            inv_match_id = match_ids[0]

                        host_row = DiscoveryHost(
                            id=str(uuid4()),
                            session_id=session_id,
                            ip_address=obs["ip_address"],
                            address_type=obs["address_type"],
                            hostname=None,
                            host_availability=obs["host_availability"],
                            inventory_match_id=inv_match_id,
                            match_status=match_status,
                            import_status="not_imported",
                            discovered_at=obs["discovered_at"],
                        )
                        db.add(host_row)
                        db.flush()

                        for po in obs["port_observations"]:
                            db.add(
                                DiscoveryPortResult(
                                    id=str(uuid4()),
                                    discovery_host_id=host_row.id,
                                    port=po["port"],
                                    protocol="tcp",
                                    result=po["result"],
                                    response_time_ms=po["response_time_ms"],
                                    error_code=po["error_code"],
                                    tested_at=po["tested_at"],
                                )
                            )

                        sess = db.get(DiscoverySession, session_id)
                        if sess is not None:
                            sess.completed_targets = completed
                            sess.error_count = errors
                        db.commit()

            # Finalize session status accurately
            with session_factory() as db:
                sess = db.get(DiscoverySession, session_id)
                if sess is not None:
                    sess.completed_targets = completed
                    sess.error_count = errors
                    sess.completed_at = utc_now()
                    if cancel_event.is_set():
                        sess.status = "cancelled"
                    elif errors > 0 and completed == 0:
                        sess.status = "failed"
                    elif errors > 0 or time.perf_counter() >= deadline:
                        sess.status = "completed_with_errors"
                    else:
                        sess.status = "completed"
                    db.commit()
                    logger.info(
                        "Discovery session finished id=%s status=%s completed=%d/%d errors=%d",
                        session_id,
                        sess.status,
                        completed,
                        len(targets),
                        errors,
                    )
        except Exception:  # noqa: BLE001
            logger.exception("Discovery session worker failed id=%s", session_id)
            with session_factory() as db:
                sess = db.get(DiscoverySession, session_id)
                if sess is not None:
                    sess.status = "failed"
                    sess.completed_at = utc_now()
                    db.commit()
        finally:
            with self._lock:
                self._active_cancels.pop(session_id, None)


discovery_executor = DiscoveryExecutionCoordinator()
