from __future__ import annotations

import errno
import ipaddress
import socket
import subprocess
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, text

from app.core.config import get_settings
from app.services.network_testing.execution_manager import (
    ActiveTestHandle,
    NetworkTestExecutionManager,
)
from app.services.network_testing.icmp_service import (
    build_ping_command,
    parse_ping_output,
    run_icmp_ping,
)
from app.services.network_testing.result_classifier import (
    classify_socket_errno,
    classify_tcp_exception,
    validate_target_ip,
)
from app.services.network_testing.tcp_service import run_tcp_connect


def _create_component(
    client: TestClient,
    name: str,
    ip: str,
    *,
    environment: str = "production",
    component_type: str = "application_server",
) -> dict:
    resp = client.post(
        "/api/v1/components",
        json={
            "name": name,
            "component_type": component_type,
            "environment": environment,
            "hostname": f"{name.lower()}.internal",
            "ip_addresses": [{"address": ip, "is_primary": True}],
        },
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


def _create_connection(
    client: TestClient,
    src_id: str,
    dst_id: str,
    ports: list[dict],
    *,
    name: str = "APP to DB",
) -> dict:
    resp = client.post(
        "/api/v1/connections",
        json={
            "name": name,
            "source_component_id": src_id,
            "destination_component_id": dst_id,
            "purpose": "Database connectivity",
            "ports": ports,
        },
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


def test_tcp_service_success_refused_validation_and_cancellation() -> None:
    # 1. Real ephemeral local TCP listener -> Success with measured response_time_ms
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as server:
        server.bind(("127.0.0.1", 0))
        server.listen(1)
        open_port = server.getsockname()[1]

        outcome = run_tcp_connect("127.0.0.1", open_port, timeout_seconds=2.0)
        assert outcome.result == "success"
        assert outcome.response_time_ms is not None
        assert outcome.response_time_ms >= 0.0
        assert outcome.error_code is None

    # 2. Closed port -> Failed (CONNECTION_REFUSED)
    closed_outcome = run_tcp_connect("127.0.0.1", open_port, timeout_seconds=1.5)
    assert closed_outcome.result == "failed"
    assert closed_outcome.error_code in ("CONNECTION_REFUSED", "TIMEOUT")

    # 3. Invalid IP & invalid port -> Error (not Failed)
    bad_ip = run_tcp_connect("not-an-ip", 5432, timeout_seconds=1.0)
    assert bad_ip.result == "error"
    assert bad_ip.error_code == "INVALID_IP"

    bad_port = run_tcp_connect("127.0.0.1", 70000, timeout_seconds=1.0)
    assert bad_port.result == "error"
    assert bad_port.error_code == "INVALID_PORT"

    # 4. Pre-cancelled handle -> Cancelled (not Failed)
    handle = ActiveTestHandle(test_id="cancel-tcp-1")
    handle.cancel()
    cancelled = run_tcp_connect("127.0.0.1", 5432, timeout_seconds=1.0, handle=handle)
    assert cancelled.result == "cancelled"
    assert cancelled.error_code == "CANCELLED"

    # 5. Classifier checks: timeout, network unreachable, permission error
    assert classify_tcp_exception(TimeoutError(), 3.0)[0:2] == ("failed", "TIMEOUT")
    assert classify_socket_errno(errno.ENETUNREACH, 3.0)[0:2] == ("failed", "NETWORK_UNREACHABLE")
    assert classify_tcp_exception(PermissionError(), 3.0)[0:2] == ("error", "PERMISSION_ERROR")


def test_icmp_service_command_parsing_missing_executable_and_cancellation() -> None:
    # Command builder uses argument lists for IPv4 & IPv6 without shell strings
    v4_cmd = build_ping_command(
        "PING.EXE",
        ipaddress.ip_address("10.10.10.20"),
        attempts=4,
        timeout_per_attempt_seconds=1.0,
        os_name="Windows",
    )
    assert v4_cmd == ["PING.EXE", "-4", "-n", "4", "-w", "1000", "10.10.10.20"]

    v6_cmd = build_ping_command(
        "PING.EXE",
        ipaddress.ip_address("2001:db8::1"),
        attempts=2,
        timeout_per_attempt_seconds=1.5,
        os_name="Windows",
    )
    assert v6_cmd == ["PING.EXE", "-6", "-n", "2", "-w", "1500", "2001:db8::1"]

    # Windows success parsing
    win_ok = parse_ping_output(
        "Reply from 127.0.0.1: bytes=32 time<1ms TTL=128\n"
        "Packets: Sent = 2, Received = 2, Lost = 0 (0% loss),\n"
        "Minimum = 0ms, Maximum = 0ms, Average = 0ms",
        "",
        return_code=0,
        attempts=2,
    )
    assert win_ok.result == "success"
    assert win_ok.packet_loss_percent == 0.0
    assert win_ok.response_time_ms == 0.0

    # Windows 100% loss parsing -> Failed with safe No ICMP Response messaging
    win_fail = parse_ping_output(
        "Request timed out.\nPackets: Sent = 2, Received = 0, Lost = 2 (100% loss),",
        "",
        return_code=1,
        attempts=2,
    )
    assert win_fail.result == "failed"
    assert win_fail.error_code == "NO_ICMP_RESPONSE"
    assert "No ICMP Response" in (win_fail.error_message or "")

    # Missing ping executable -> Error (not Failed)
    with patch("app.services.network_testing.icmp_service.resolve_ping_executable", return_value=None):
        missing = run_icmp_ping("127.0.0.1", attempts=1)
        assert missing.result == "error"
        assert missing.error_code == "PING_EXECUTABLE_MISSING"

    # Public IP policy check
    try:
        validate_target_ip("8.8.8.8", allow_public_ips=False)
        raise AssertionError("Expected public IP rejection")
    except ValueError as exc:
        assert "public" in str(exc).lower()

    # Cancellation -> Cancelled
    handle = ActiveTestHandle(test_id="cancel-icmp-1")
    handle.cancel()
    cancelled = run_icmp_ping("127.0.0.1", attempts=2, handle=handle)
    assert cancelled.result == "cancelled"

    # Real local ICMP ping on loopback (Windows native ping)
    real_loopback = run_icmp_ping("127.0.0.1", attempts=1, timeout_per_attempt_seconds=1.0)
    assert real_loopback.result in ("success", "failed")


def test_local_test_indirect_rule_and_pam_direct_per_port_summary(client: TestClient) -> None:
    app_comp = _create_component(client, "APP-SERVER-01", "10.10.1.10")
    db_comp = _create_component(
        client,
        "DB-SERVER-01",
        "127.0.0.1",
        component_type="database_server",
    )
    other_comp = _create_component(client, "BASTION-01", "10.10.9.5")

    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as server:
        server.bind(("127.0.0.1", 0))
        server.listen(2)
        open_port = server.getsockname()[1]

        conn = _create_connection(
            client,
            app_comp["id"],
            db_comp["id"],
            ports=[
                {"protocol": "tcp", "port": open_port, "description": "Primary DB"},
                {"protocol": "tcp", "port": 6432, "description": "PgBouncer"},
            ],
        )
        port_primary = next(p for p in conn["ports"] if p["port"] == open_port)
        port_secondary = next(p for p in conn["ports"] if p["port"] == 6432)

        # 1. Execute Local TCP test attempting to spoof execution_origin as APP-SERVER-01.
        # Backend MUST enforce execution_origin="InfraFlow Host" and applicability="indirect"!
        local_resp = client.post(
            "/api/v1/network-tests/local",
            json={
                "test_type": "TCP",
                "execution_origin": "APP-SERVER-01",
                "destination_ip": "127.0.0.1",
                "destination_port": open_port,
                "connection_id": conn["id"],
                "connection_port_id": port_primary["id"],
            },
        )
        assert local_resp.status_code == 201, local_resp.text
        local_record = local_resp.json()
        assert local_record["result"] == "success"
        assert local_record["execution_method"] == "local"
        assert local_record["execution_origin"] == "InfraFlow Host"
        assert local_record["applicability"] == "indirect"

    # 2. Verify that the successful Indirect Local test did NOT mark the Connection as Verified!
    summary_after_local = client.get(f"/api/v1/connections/{conn['id']}/testing-summary")
    assert summary_after_local.status_code == 200
    s1 = summary_after_local.json()
    assert s1["overall_status"] == "untested"
    assert s1["has_indirect_observations"] is True
    assert s1["latest_applicable_test"] is None
    p1_summary = next(p for p in s1["ports"] if p["connection_port_id"] == port_primary["id"])
    assert p1_summary["status"] == "untested"
    assert p1_summary["has_indirect_observations"] is True

    # 3. Record a PAM test with an Unknown origin -> must be classified "unknown" and NOT Direct
    t0 = datetime.now(timezone.utc) - timedelta(hours=3)
    pam_unknown = client.post(
        "/api/v1/network-tests/pam",
        json={
            "test_type": "TCP",
            "execution_method": "PAM",
            "execution_origin": "external-unknown-jumpbox",
            "connection_id": conn["id"],
            "connection_port_id": port_primary["id"],
            "destination_ip": "127.0.0.1",
            "destination_port": open_port,
            "result": "SUCCESS",
            "tested_at": t0.isoformat(),
        },
    )
    assert pam_unknown.status_code == 201, pam_unknown.text
    assert pam_unknown.json()["applicability"] == "unknown"

    # 4. Record a PAM test from another known component (BASTION-01) -> "indirect"
    pam_other = client.post(
        "/api/v1/network-tests/pam",
        json={
            "test_type": "TCP",
            "execution_method": "PAM",
            "execution_origin": "BASTION-01",
            "execution_component_id": other_comp["id"],
            "connection_id": conn["id"],
            "connection_port_id": port_primary["id"],
            "destination_ip": "127.0.0.1",
            "destination_port": open_port,
            "result": "SUCCESS",
            "tested_at": (t0 + timedelta(minutes=10)).isoformat(),
        },
    )
    assert pam_other.status_code == 201, pam_other.text
    assert pam_other.json()["applicability"] == "indirect"

    # Connection is STILL untested because no Direct test exists yet
    assert (
        client.get(f"/api/v1/connections/{conn['id']}/testing-summary").json()["overall_status"]
        == "untested"
    )

    # 5. Record a Direct PAM SUCCESS test on primary port from APP-SERVER-01
    t_direct_ok = datetime.now(timezone.utc) - timedelta(hours=2)
    pam_direct_ok = client.post(
        "/api/v1/network-tests/pam",
        json={
            "test_type": "TCP",
            "execution_method": "PAM",
            "execution_origin": "APP-SERVER-01",
            "execution_component_id": app_comp["id"],
            "connection_id": conn["id"],
            "connection_port_id": port_primary["id"],
            "destination_ip": "127.0.0.1",
            "destination_port": open_port,
            "result": "SUCCESS",
            "response_time_ms": 8.4,
            "tested_at": t_direct_ok.isoformat(),
            "notes": "Verified via PAM nc -zv",
        },
    )
    assert pam_direct_ok.status_code == 201, pam_direct_ok.text
    direct_rec = pam_direct_ok.json()
    assert direct_rec["applicability"] == "direct"
    assert direct_rec["source_ip_snapshot"] == "10.10.1.10"
    assert direct_rec["tested_at"] != direct_rec["created_at"]

    # Primary port is Verified, secondary port is Untested -> overall_status == "partially_verified"
    s2 = client.get(f"/api/v1/connections/{conn['id']}/testing-summary").json()
    assert s2["overall_status"] == "partially_verified"
    assert (
        next(p for p in s2["ports"] if p["connection_port_id"] == port_primary["id"])["status"]
        == "verified"
    )
    assert (
        next(p for p in s2["ports"] if p["connection_port_id"] == port_secondary["id"])["status"]
        == "untested"
    )

    # 6. Record a Direct PAM FAILED test on secondary port (6432)
    pam_direct_fail = client.post(
        "/api/v1/network-tests/pam",
        json={
            "test_type": "TCP",
            "execution_method": "PAM",
            "execution_origin": "APP-SERVER-01",
            "execution_component_id": app_comp["id"],
            "connection_id": conn["id"],
            "connection_port_id": port_secondary["id"],
            "destination_ip": "127.0.0.1",
            "destination_port": 6432,
            "result": "FAILED",
            "tested_at": (t_direct_ok + timedelta(minutes=5)).isoformat(),
        },
    )
    assert pam_direct_fail.status_code == 201, pam_direct_fail.text

    # Per-port statuses remain distinct: primary=verified, secondary=failed, overall=failed
    s3 = client.get(f"/api/v1/connections/{conn['id']}/testing-summary").json()
    assert s3["overall_status"] == "failed"
    assert (
        next(p for p in s3["ports"] if p["connection_port_id"] == port_primary["id"])["status"]
        == "verified"
    )
    assert (
        next(p for p in s3["ports"] if p["connection_port_id"] == port_secondary["id"])["status"]
        == "failed"
    )

    # Batch testing summaries endpoint used by Topology Testing View
    batch = client.get(f"/api/v1/connections/testing-summaries?ids={conn['id']}")
    assert batch.status_code == 200
    assert batch.json()[conn["id"]]["overall_status"] == "failed"


def test_pam_validation_rejects_invalid_port_combinations(client: TestClient) -> None:
    a = _create_component(client, "WEB-01", "10.20.1.10")
    b = _create_component(client, "APP-01", "10.20.2.10")
    c = _create_component(client, "DB-01", "10.20.3.10")

    conn1 = _create_connection(
        client, a["id"], b["id"], ports=[{"protocol": "tcp", "port": 8080}]
    )
    conn2 = _create_connection(
        client, b["id"], c["id"], ports=[{"protocol": "tcp", "port": 5432}]
    )
    now_iso = datetime.now(timezone.utc).isoformat()

    # Cross-connection port ID must fail
    wrong_port = client.post(
        "/api/v1/network-tests/pam",
        json={
            "test_type": "TCP",
            "execution_origin": "WEB-01",
            "connection_id": conn1["id"],
            "connection_port_id": conn2["ports"][0]["id"],
            "destination_ip": "10.20.2.10",
            "destination_port": 5432,
            "result": "SUCCESS",
            "tested_at": now_iso,
        },
    )
    assert wrong_port.status_code == 400
    assert wrong_port.json()["error"]["code"] == "INVALID_CONNECTION_PORT"

    # ICMP test with port number must fail validation
    icmp_with_port = client.post(
        "/api/v1/network-tests/pam",
        json={
            "test_type": "ICMP",
            "execution_origin": "WEB-01",
            "connection_id": conn1["id"],
            "destination_ip": "10.20.2.10",
            "destination_port": 8080,
            "result": "SUCCESS",
            "tested_at": now_iso,
        },
    )
    assert icmp_with_port.status_code == 422


def test_historical_ip_snapshot_server_availability_and_archive_preservation(
    client: TestClient,
) -> None:
    comp = _create_component(client, "SRV-HIST-01", "10.30.1.10")
    old_ip_id = comp["ip_addresses"][0]["id"]

    # Record a standalone ICMP failure observation via PAM (or mocked Local ping)
    with patch(
        "app.services.network_test_service.run_icmp_ping",
        return_value=parse_ping_output(
            "Request timed out.\nPackets: Sent = 4, Received = 0, Lost = 4 (100% loss),",
            "",
            return_code=1,
            attempts=4,
        ),
    ):
        icmp_resp = client.post(
            "/api/v1/network-tests/local",
            json={
                "test_type": "ICMP",
                "destination_ip": "10.30.1.10",
                "target_component_id": comp["id"],
            },
        )
    assert icmp_resp.status_code == 201
    test_id = icmp_resp.json()["id"]
    assert icmp_resp.json()["result"] == "failed"
    assert icmp_resp.json()["applicability"] is None

    # Server availability shows no_icmp_response (not absolute offline)
    comp_hist = client.get(f"/api/v1/components/{comp['id']}/network-tests")
    assert comp_hist.status_code == 200
    assert comp_hist.json()["icmp_status"] == "no_icmp_response"
    assert comp_hist.json()["total"] == 1

    # Change component's IP address to a new IP
    upd = client.patch(
        f"/api/v1/components/{comp['id']}/ip-addresses/{old_ip_id}",
        json={"address": "10.30.1.99"},
    )
    assert upd.status_code == 200

    # Previous test record MUST still preserve the original tested IP (10.30.1.10)
    fetched = client.get(f"/api/v1/network-tests/{test_id}")
    assert fetched.status_code == 200
    assert fetched.json()["destination_ip"] == "10.30.1.10"

    # Archiving component preserves test history
    arch = client.post(f"/api/v1/components/{comp['id']}/archive")
    assert arch.status_code == 200
    hist_after_archive = client.get(f"/api/v1/components/{comp['id']}/network-tests")
    assert hist_after_archive.status_code == 200
    assert hist_after_archive.json()["total"] == 1

    # Overview and history filters work
    overview = client.get("/api/v1/network-tests/summary")
    assert overview.status_code == 200
    assert overview.json()["total_tests"] >= 1
    assert overview.json()["failed_tests"] >= 1

    filtered = client.get(
        "/api/v1/network-tests?test_type=icmp&execution_method=local&result=failed"
    )
    assert filtered.status_code == 200
    assert any(item["id"] == test_id for item in filtered.json()["items"])


def test_concurrency_limit_enforcement(client: TestClient) -> None:
    mgr = NetworkTestExecutionManager()
    max_slots = get_settings().network_test_max_concurrency

    # Saturate default execution manager slots temporarily
    from app.services.network_testing.execution_manager import execution_manager

    acquired_ids: list[str] = []
    try:
        for i in range(max_slots):
            tid = f"slot-hold-{i}"
            execution_manager.acquire(tid, max_concurrency=max_slots)
            acquired_ids.append(tid)

        blocked = client.post(
            "/api/v1/network-tests/local",
            json={
                "test_type": "TCP",
                "destination_ip": "127.0.0.1",
                "destination_port": 5432,
            },
        )
        assert blocked.status_code == 429
        assert blocked.json()["error"]["code"] == "CONCURRENCY_LIMIT_REACHED"
    finally:
        for tid in acquired_ids:
            execution_manager.release(tid)
        assert mgr.active_count() == 0


def test_alembic_upgrade_from_phase3_to_phase4_preserves_data(tmp_path: Path) -> None:
    db_file = tmp_path / "phase3_to_4.db"
    db_url = f"sqlite:///{db_file.as_posix()}"

    backend_dir = Path(__file__).resolve().parents[1]
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "migrations"))
    cfg.set_main_option("sqlalchemy.url", db_url)

    # Upgrade to Phase 3 head first and insert a real Phase 3 component
    command.upgrade(cfg, "20261222_0004")
    engine = create_engine(db_url)
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO infrastructure_components "
                "(id, name, component_type, environment, status, created_at, updated_at) "
                "VALUES ('comp-p3', 'LEGACY-APP', 'application_server', 'production', 'active', "
                "'2026-12-22T00:00:00Z', '2026-12-22T00:00:00Z')"
            )
        )

    # Upgrade to Phase 4 head without resetting data
    command.upgrade(cfg, "head")
    inspector = inspect(engine)
    assert "network_tests" in inspector.get_table_names()

    with engine.connect() as conn:
        row = conn.execute(
            text("SELECT name FROM infrastructure_components WHERE id = 'comp-p3'")
        ).scalar()
        assert row == "LEGACY-APP"
    engine.dispose()
