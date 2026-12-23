from __future__ import annotations

import socket
import threading
import time
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from app.services.discovery.scope_validator import (
    DiscoveryScopeValidationError,
    validate_discovery_scope,
)

BACKEND_DIR = Path(__file__).resolve().parents[1]


def _start_ephemeral_tcp_listener() -> tuple[socket.socket, int, threading.Event]:
    """Start a local TCP listener on 127.0.0.1 with an OS-assigned port."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    sock.bind(("127.0.0.1", 0))
    sock.listen(5)
    sock.settimeout(0.2)
    port = sock.getsockname()[1]
    stop_event = threading.Event()

    def _accept_loop() -> None:
        while not stop_event.is_set():
            try:
                conn, _ = sock.accept()
                conn.close()
            except socket.timeout:
                continue
            except OSError:
                break

    thread = threading.Thread(target=_accept_loop, daemon=True)
    thread.start()
    return sock, port, stop_event


def _find_unused_local_port() -> int:
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
    sock.close()
    return port


def _wait_for_session_completion(
    client: TestClient, session_id: str, timeout: float = 15.0
) -> dict:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        resp = client.get(f"/api/v1/discovery/sessions/{session_id}")
        assert resp.status_code == 200
        body = resp.json()
        if body["status"] in ("completed", "completed_with_errors", "failed", "cancelled"):
            return body
        time.sleep(0.1)
    raise AssertionError(f"Discovery session {session_id} did not finish within {timeout}s")


# ---------------------------------------------------------------------------
# 1. Scope Validator Unit Tests
# ---------------------------------------------------------------------------


def test_scope_validator_accepts_private_ipv4_ipv6_and_cidr() -> None:
    res = validate_discovery_scope(
        raw_target_scope="127.0.0.1, 10.10.1.0/30, ::1",
        discovery_methods=["icmp", "tcp"],
        selected_ports=[80, 443, 80],  # deduplicated
        max_targets=64,
        max_ports=15,
        allow_public_ips=False,
    )
    assert res.resolved_targets == ["127.0.0.1", "10.10.1.1", "10.10.1.2", "::1"]
    assert res.selected_ports == [80, 443]
    assert res.target_count == 4
    assert res.estimated_max_operations == 4 * (1 + 2)


def test_scope_validator_rejects_oversized_cidr_and_port_limits() -> None:
    with pytest.raises(DiscoveryScopeValidationError) as exc_cidr:
        validate_discovery_scope(
            raw_target_scope="10.0.0.0/16",
            discovery_methods=["icmp"],
            selected_ports=[],
            max_targets=64,
            max_ports=15,
            allow_public_ips=False,
        )
    assert exc_cidr.value.code == "TARGET_SCOPE_LIMIT_EXCEEDED"

    with pytest.raises(DiscoveryScopeValidationError) as exc_ports:
        validate_discovery_scope(
            raw_target_scope="127.0.0.1",
            discovery_methods=["tcp"],
            selected_ports=list(range(1, 20)),
            max_targets=64,
            max_ports=15,
            allow_public_ips=False,
        )
    assert exc_ports.value.code == "PORT_LIMIT_EXCEEDED"


def test_scope_validator_rejects_public_ips_by_default_and_invalid_inputs() -> None:
    with pytest.raises(DiscoveryScopeValidationError) as exc_pub:
        validate_discovery_scope(
            raw_target_scope="8.8.8.8",
            discovery_methods=["icmp"],
            selected_ports=[],
            max_targets=64,
            max_ports=15,
            allow_public_ips=False,
        )
    assert exc_pub.value.code == "PUBLIC_TARGET_PROHIBITED"

    with pytest.raises(DiscoveryScopeValidationError) as exc_pub_cidr:
        validate_discovery_scope(
            raw_target_scope="1.1.1.0/30",
            discovery_methods=["icmp"],
            selected_ports=[],
            max_targets=64,
            max_ports=15,
            allow_public_ips=False,
        )
    assert exc_pub_cidr.value.code == "PUBLIC_TARGET_PROHIBITED"

    with pytest.raises(DiscoveryScopeValidationError) as exc_invalid:
        validate_discovery_scope(
            raw_target_scope="not-an-ip",
            discovery_methods=["icmp"],
            selected_ports=[],
            max_targets=64,
            max_ports=15,
            allow_public_ips=False,
        )
    assert exc_invalid.value.code == "INVALID_IP"

    with pytest.raises(DiscoveryScopeValidationError) as exc_no_ports:
        validate_discovery_scope(
            raw_target_scope="127.0.0.1",
            discovery_methods=["tcp"],
            selected_ports=[],
            max_targets=64,
            max_ports=15,
            allow_public_ips=False,
        )
    assert exc_no_ports.value.code == "TCP_PORTS_REQUIRED"


# ---------------------------------------------------------------------------
# 2. Session Lifecycle, Authorization Gate, Execution & Port Classification
# ---------------------------------------------------------------------------


def test_discovery_session_lifecycle_authorization_and_tcp_execution(client: TestClient) -> None:
    sock, open_port, stop_event = _start_ephemeral_tcp_listener()
    closed_port = _find_unused_local_port()
    try:
        # Create draft session
        create_resp = client.post(
            "/api/v1/discovery/sessions",
            json={
                "name": "Local Loopback Discovery",
                "description": "Verify local listener and closed port",
                "target_scope": "127.0.0.1",
                "discovery_methods": ["tcp"],
                "selected_ports": [open_port, closed_port],
            },
        )
        assert create_resp.status_code == 201
        session = create_resp.json()
        session_id = session["id"]
        assert session["status"] == "draft"
        assert session["execution_origin"] == "InfraFlow Host"
        assert session["authorization_confirmed"] is False

        # Edit draft session before execution
        patch_resp = client.patch(
            f"/api/v1/discovery/sessions/{session_id}",
            json={"name": "Local Loopback Discovery Updated"},
        )
        assert patch_resp.status_code == 200
        assert patch_resp.json()["name"] == "Local Loopback Discovery Updated"

        # Validate scope
        val_resp = client.post(f"/api/v1/discovery/sessions/{session_id}/validate")
        assert val_resp.status_code == 200
        val_data = val_resp.json()
        assert val_data["valid"] is True
        assert val_data["target_count"] == 1
        assert val_data["estimated_max_operations"] == 2

        # Reject start without explicit authorization confirmation
        unauth_resp = client.post(
            f"/api/v1/discovery/sessions/{session_id}/start",
            json={"authorization_confirmed": False},
        )
        assert unauth_resp.status_code == 400
        assert unauth_resp.json()["error"]["code"] == "AUTHORIZATION_REQUIRED"

        # Start with explicit authorization
        start_resp = client.post(
            f"/api/v1/discovery/sessions/{session_id}/start",
            json={"authorization_confirmed": True},
        )
        assert start_resp.status_code == 200
        assert start_resp.json()["authorization_confirmed"] is True

        # Wait for completion
        done = _wait_for_session_completion(client, session_id)
        assert done["status"] == "completed"
        assert done["completed_targets"] == 1
        assert done["discovered_host_count"] == 1
        assert done["awaiting_review_count"] == 1

        # Re-starting a completed session must be rejected
        restart_resp = client.post(
            f"/api/v1/discovery/sessions/{session_id}/start",
            json={"authorization_confirmed": True},
        )
        assert restart_resp.status_code == 400

        # Check discovered host and port results
        hosts_resp = client.get(f"/api/v1/discovery/sessions/{session_id}/hosts")
        assert hosts_resp.status_code == 200
        hosts = hosts_resp.json()["items"]
        assert len(hosts) == 1
        host = hosts[0]
        assert host["ip_address"] == "127.0.0.1"
        assert host["host_availability"] == "not_tested"
        assert host["import_status"] == "not_imported"
        assert host["match_status"] == "no_match"

        # Verify NO automatic inventory import occurred
        comp_list = client.get("/api/v1/components").json()
        assert comp_list["total"] == 0

        ports_by_num = {p["port"]: p["result"] for p in host["port_results"]}
        assert ports_by_num[open_port] == "open"
        assert ports_by_num[closed_port] in ("closed", "filtered_no_response")

        # Dedicated port-results endpoint
        pr_resp = client.get(f"/api/v1/discovery/hosts/{host['id']}/port-results")
        assert pr_resp.status_code == 200
        assert len(pr_resp.json()) == 2
    finally:
        stop_event.set()
        sock.close()


# ---------------------------------------------------------------------------
# 3. Inventory Matching, Selective Create/Link, Exclude & Bulk Import
# ---------------------------------------------------------------------------


def test_discovery_inventory_matching_selective_import_link_exclude_and_dashboard(
    client: TestClient,
) -> None:
    # Seed an existing component with IP 127.0.0.1
    comp_resp = client.post(
        "/api/v1/components",
        json={
            "name": "EXISTING-APP-01",
            "component_type": "application_server",
            "environment": "production",
            "owner": "Platform Team",
            "description": "Original official inventory record",
        },
    )
    assert comp_resp.status_code == 201
    existing_comp = comp_resp.json()
    ip_resp = client.post(
        f"/api/v1/components/{existing_comp['id']}/ip-addresses",
        json={"address": "127.0.0.1", "is_primary": True},
    )
    assert ip_resp.status_code == 201

    sock, open_port, stop_event = _start_ephemeral_tcp_listener()
    try:
        # Discover 3 loopback IPs: 127.0.0.1 (matches EXISTING-APP-01), 127.0.0.2, 127.0.0.3
        create_resp = client.post(
            "/api/v1/discovery/sessions",
            json={
                "name": "Inventory Reconciliation Session",
                "target_scope": "127.0.0.1, 127.0.0.2, 127.0.0.3",
                "discovery_methods": ["tcp"],
                "selected_ports": [open_port],
            },
        )
        assert create_resp.status_code == 201
        session_id = create_resp.json()["id"]

        start_resp = client.post(
            f"/api/v1/discovery/sessions/{session_id}/start",
            json={"authorization_confirmed": True},
        )
        assert start_resp.status_code == 200
        _wait_for_session_completion(client, session_id)

        hosts = client.get(f"/api/v1/discovery/sessions/{session_id}/hosts").json()["items"]
        hosts_by_ip = {h["ip_address"]: h for h in hosts}
        assert len(hosts_by_ip) == 3

        # 127.0.0.1 should match EXISTING-APP-01
        h1 = hosts_by_ip["127.0.0.1"]
        assert h1["match_status"] == "exact_ip_match"
        assert h1["inventory_match_id"] == existing_comp["id"]
        assert h1["matched_components"][0]["name"] == "EXISTING-APP-01"

        # 127.0.0.2 and 127.0.0.3 should have no_match
        h2 = hosts_by_ip["127.0.0.2"]
        h3 = hosts_by_ip["127.0.0.3"]
        assert h2["match_status"] == "no_match"
        assert h3["match_status"] == "no_match"

        # Action 1: Non-destructive LINK 127.0.0.1 to EXISTING-APP-01
        link_resp = client.post(
            f"/api/v1/discovery/hosts/{h1['id']}/import",
            json={
                "action": "link",
                "existing_component_id": existing_comp["id"],
                "add_ip_if_missing": False,
            },
        )
        assert link_resp.status_code == 201
        assert link_resp.json()["import_action"] == "linked"

        # Confirm EXISTING-APP-01 attributes were NOT overwritten
        comp_after = client.get(f"/api/v1/components/{existing_comp['id']}").json()
        assert comp_after["name"] == "EXISTING-APP-01"
        assert comp_after["owner"] == "Platform Team"
        assert comp_after["description"] == "Original official inventory record"

        # Action 2: CREATE new component from 127.0.0.2
        create_imp_resp = client.post(
            f"/api/v1/discovery/hosts/{h2['id']}/import",
            json={
                "action": "create",
                "name": "DISCOVERED-NODE-02",
                "component_type": "database_server",
                "environment": "staging",
                "owner": "DBA Team",
                "description": "Reviewed and imported from discovery",
            },
        )
        assert create_imp_resp.status_code == 201
        imp_rec = create_imp_resp.json()
        assert imp_rec["import_action"] == "created"
        new_comp = client.get(f"/api/v1/components/{imp_rec['component_id']}").json()
        assert new_comp["name"] == "DISCOVERED-NODE-02"
        assert new_comp["ip_addresses"][0]["address"] == "127.0.0.2"

        # Action 3: EXCLUDE 127.0.0.3
        excl_resp = client.post(f"/api/v1/discovery/hosts/{h3['id']}/exclude")
        assert excl_resp.status_code == 200
        assert excl_resp.json()["import_status"] == "excluded"

        # Verify overview, dashboard, and global search integration
        overview = client.get("/api/v1/discovery/overview").json()
        assert overview["total_sessions"] == 1
        assert overview["total_discovered_hosts"] == 3
        assert overview["imported_hosts"] == 2
        assert overview["awaiting_review_hosts"] == 0

        dash = client.get("/api/v1/dashboard/overview").json()
        assert dash["counts"]["total_discovery_sessions"] == 1
        assert dash["counts"]["discovery_awaiting_review"] == 0

        search = client.get("/api/v1/search", params={"q": "Reconciliation"}).json()
        assert any(item["entity_type"] == "discovery_session" for item in search["items"])
    finally:
        stop_event.set()
        sock.close()


def test_discovery_bulk_import_transactional_and_rollback_on_error(client: TestClient) -> None:
    sock, open_port, stop_event = _start_ephemeral_tcp_listener()
    try:
        create_resp = client.post(
            "/api/v1/discovery/sessions",
            json={
                "name": "Bulk Import Test",
                "target_scope": "127.0.0.4, 127.0.0.5",
                "discovery_methods": ["tcp"],
                "selected_ports": [open_port],
            },
        )
        session_id = create_resp.json()["id"]
        client.post(
            f"/api/v1/discovery/sessions/{session_id}/start",
            json={"authorization_confirmed": True},
        )
        _wait_for_session_completion(client, session_id)

        hosts = client.get(f"/api/v1/discovery/sessions/{session_id}/hosts").json()["items"]
        assert len(hosts) == 2

        # Attempt bulk import with one valid and one non-existent host -> must roll back completely
        bad_bulk = client.post(
            "/api/v1/discovery/hosts/bulk-import",
            json={
                "items": [
                    {
                        "host_id": hosts[0]["id"],
                        "action": "create",
                        "name": "SHOULD-ROLLBACK",
                        "component_type": "application_server",
                        "environment": "unspecified",
                    },
                    {
                        "host_id": "nonexistent-host-id",
                        "action": "create",
                        "name": "BAD-HOST",
                        "component_type": "application_server",
                        "environment": "unspecified",
                    },
                ]
            },
        )
        assert bad_bulk.status_code == 404
        assert client.get("/api/v1/components").json()["total"] == 0

        # Valid bulk import succeeds atomically
        ok_bulk = client.post(
            "/api/v1/discovery/hosts/bulk-import",
            json={
                "items": [
                    {
                        "host_id": hosts[0]["id"],
                        "action": "create",
                        "name": "BULK-HOST-1",
                        "component_type": "application_server",
                        "environment": "staging",
                    },
                    {
                        "host_id": hosts[1]["id"],
                        "action": "create",
                        "name": "BULK-HOST-2",
                        "component_type": "cache_server",
                        "environment": "staging",
                    },
                ]
            },
        )
        assert ok_bulk.status_code == 201
        assert ok_bulk.json()["imported_count"] == 2
        assert client.get("/api/v1/components").json()["total"] == 2
    finally:
        stop_event.set()
        sock.close()


# ---------------------------------------------------------------------------
# 4. Alembic Migration Preservation Test (Phase 4 -> Phase 5)
# ---------------------------------------------------------------------------


def test_alembic_migration_phase4_to_phase5_preserves_existing_data(tmp_path: Path) -> None:
    db_file = tmp_path / "phase4_to_5.db"
    settings = Settings(
        environment="testing",
        database_url=f"sqlite:///{db_file.as_posix()}",
        data_dir=tmp_path / "data",
        logs_dir=tmp_path / "logs",
        exports_dir=tmp_path / "exports",
        sqlite_wal_mode=True,
    )
    alembic_cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    alembic_cfg.set_main_option("sqlalchemy.url", settings.resolved_database_url)

    # Upgrade to Phase 4 revision first and seed a pre-migration component directly in SQLite
    command.upgrade(alembic_cfg, "20261222_0005")
    from datetime import datetime, timezone
    from sqlalchemy import text
    from app.database.session import build_engine

    engine = build_engine(settings)
    now = datetime.now(timezone.utc).isoformat()
    try:
        with engine.begin() as conn:
            conn.execute(
                text(
                    "INSERT INTO infrastructure_components "
                    "(id, name, component_type, environment, status, created_at, updated_at) "
                    "VALUES ('comp_pre_p5', 'PRE-MIGRATION-SRV', 'application_server', 'production', 'active', :now, :now)"
                ),
                {"now": now},
            )
    finally:
        engine.dispose()

    # Upgrade to head (through Phase 5 and Phase 9)
    command.upgrade(alembic_cfg, "head")
    app_after = create_app(settings)
    with TestClient(app_after) as c2:
        comps = c2.get("/api/v1/components").json()
        assert comps["total"] == 1
        assert comps["items"][0]["name"] == "PRE-MIGRATION-SRV"

        overview = c2.get("/api/v1/discovery/overview").json()
        assert overview["total_sessions"] == 0
