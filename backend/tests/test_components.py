from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.database.session import build_engine
from app.main import create_app

BACKEND_DIR = Path(__file__).resolve().parents[1]


def test_component_crud_search_filter_sort_and_pagination(client: TestClient) -> None:
    app_res = client.post(
        "/api/v1/components",
        json={
            "name": "APP-SERVER-01",
            "component_type": "application_server",
            "hostname": "app01.prod.local",
            "description": "Primary Java API host",
            "purpose": "Order processing",
            "environment": "production",
            "operating_system": "Ubuntu 24.04 LTS",
            "cpu_cores": 8,
            "memory_gb": 32.0,
            "storage_gb": 500.0,
            "owner": "Core Platform",
            "ip_addresses": [
                {"address": "10.10.1.10", "label": "eth0", "is_primary": True},
                {"address": "2001:0db8:0000:0000:0000:0000:0000:0010", "label": "ipv6", "is_primary": False},
            ],
        },
    )
    assert app_res.status_code == 201
    app_comp = app_res.json()
    assert app_comp["name"] == "APP-SERVER-01"
    assert app_comp["status"] == "active"
    assert len(app_comp["ip_addresses"]) == 2
    assert app_comp["ip_addresses"][0]["address"] == "10.10.1.10"
    assert app_comp["ip_addresses"][0]["address_type"] == "ipv4"
    assert app_comp["ip_addresses"][1]["address"] == "2001:db8::10"
    assert app_comp["ip_addresses"][1]["address_type"] == "ipv6"

    db_res = client.post(
        "/api/v1/components",
        json={
            "name": "DB-SERVER-01",
            "component_type": "database_server",
            "hostname": "db01.prod.local",
            "environment": "production",
            "ip_addresses": [{"address": "10.10.2.20", "is_primary": True}],
        },
    )
    assert db_res.status_code == 201

    stg_res = client.post(
        "/api/v1/components",
        json={
            "name": "WEB-SERVER-STG",
            "component_type": "web_server",
            "environment": "staging",
        },
    )
    assert stg_res.status_code == 201

    # Search by IP address
    by_ip = client.get("/api/v1/components", params={"search": "10.10.2.20"}).json()
    assert by_ip["total"] == 1
    assert by_ip["items"][0]["name"] == "DB-SERVER-01"

    # Search by description
    by_desc = client.get("/api/v1/components", params={"search": "Java API"}).json()
    assert by_desc["total"] == 1
    assert by_desc["items"][0]["id"] == app_comp["id"]

    # Combined filters: Production + Database Server + Active
    filtered = client.get(
        "/api/v1/components",
        params={"type": "database_server", "environment": "production", "status": "active"},
    ).json()
    assert filtered["total"] == 1
    assert filtered["items"][0]["name"] == "DB-SERVER-01"

    # Sorting & pagination
    page1 = client.get(
        "/api/v1/components",
        params={"sort_by": "name", "sort_order": "asc", "page": 1, "page_size": 2},
    ).json()
    assert page1["total"] == 3
    assert page1["total_pages"] == 2
    assert [i["name"] for i in page1["items"]] == ["APP-SERVER-01", "DB-SERVER-01"]

    page2 = client.get(
        "/api/v1/components",
        params={"sort_by": "name", "sort_order": "asc", "page": 2, "page_size": 2},
    ).json()
    assert [i["name"] for i in page2["items"]] == ["WEB-SERVER-STG"]

    # Update component without changing its stable ID
    patch_res = client.patch(
        f"/api/v1/components/{app_comp['id']}",
        json={"name": "APP-SERVER-CORE", "cpu_cores": 16},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["id"] == app_comp["id"]
    assert patch_res.json()["name"] == "APP-SERVER-CORE"
    assert patch_res.json()["cpu_cores"] == 16


def test_ip_address_validation_reusability_and_primary_rules(client: TestClient) -> None:
    comp1 = client.post(
        "/api/v1/components",
        json={"name": "NODE-A", "component_type": "firewall", "environment": "production"},
    ).json()
    comp2 = client.post(
        "/api/v1/components",
        json={"name": "NODE-B", "component_type": "firewall", "environment": "dr"},
    ).json()

    # Invalid IP rejected
    bad_ip = client.post(
        f"/api/v1/components/{comp1['id']}/ip-addresses",
        json={"address": "999.999.1.1"},
    )
    assert bad_ip.status_code == 422
    assert bad_ip.json()["error"]["code"] == "VALIDATION_ERROR"

    # First IP automatically becomes primary
    ip1 = client.post(
        f"/api/v1/components/{comp1['id']}/ip-addresses",
        json={"address": "192.168.10.1", "label": "mgmt"},
    ).json()
    assert ip1["is_primary"] is True

    # Duplicate IP on the SAME component rejected
    dup = client.post(
        f"/api/v1/components/{comp1['id']}/ip-addresses",
        json={"address": "192.168.10.1"},
    )
    assert dup.status_code == 409
    assert dup.json()["error"]["code"] == "DUPLICATE_IP_ADDRESS"

    # Same IP on a DIFFERENT component is allowed (IP is not global identity)
    reused = client.post(
        f"/api/v1/components/{comp2['id']}/ip-addresses",
        json={"address": "192.168.10.1", "label": "dr-nat"},
    )
    assert reused.status_code == 201

    # Adding second IP as primary unsets previous primary atomically
    ip2 = client.post(
        f"/api/v1/components/{comp1['id']}/ip-addresses",
        json={"address": "10.0.0.5", "label": "data", "is_primary": True},
    ).json()
    assert ip2["is_primary"] is True

    detail = client.get(f"/api/v1/components/{comp1['id']}").json()
    primaries = [ip["id"] for ip in detail["ip_addresses"] if ip["is_primary"]]
    assert primaries == [ip2["id"]]

    # Cross-component IP update rejected
    cross = client.patch(
        f"/api/v1/components/{comp2['id']}/ip-addresses/{ip2['id']}",
        json={"label": "hijack"},
    )
    assert cross.status_code == 404
    assert cross.json()["error"]["code"] == "IP_ADDRESS_NOT_FOUND"

    # Deleting primary promotes remaining IP automatically
    assert client.delete(f"/api/v1/components/{comp1['id']}/ip-addresses/{ip2['id']}").status_code == 204
    after_delete = client.get(f"/api/v1/components/{comp1['id']}").json()
    assert len(after_delete["ip_addresses"]) == 1
    assert after_delete["ip_addresses"][0]["id"] == ip1["id"]
    assert after_delete["ip_addresses"][0]["is_primary"] is True


def test_full_phase2_cross_diagram_consistency_and_archive_lifecycle(client: TestClient) -> None:
    # 1. Create component with multiple IPs
    comp = client.post(
        "/api/v1/components",
        json={
            "name": "SHARED-APP-01",
            "component_type": "application_server",
            "hostname": "shared-app-01.internal",
            "environment": "production",
            "ip_addresses": [
                {"address": "10.20.1.10", "label": "eth0", "is_primary": True},
                {"address": "10.20.1.11", "label": "eth1", "is_primary": False},
            ],
        },
    ).json()
    comp_id = comp["id"]

    # 2. Create two diagrams and place the SAME component on both
    diag_a = client.post("/api/v1/diagrams", json={"name": "Diagram A", "environment": "production"}).json()["id"]
    diag_b = client.post("/api/v1/diagrams", json={"name": "Diagram B", "environment": "production"}).json()["id"]

    node_a = client.post(
        f"/api/v1/diagrams/{diag_a}/nodes",
        json={"existing_component_id": comp_id, "position_x": 100.0, "position_y": 120.0},
    )
    assert node_a.status_code == 201
    node_a_id = node_a.json()["id"]

    node_b = client.post(
        f"/api/v1/diagrams/{diag_b}/nodes",
        json={"existing_component_id": comp_id, "position_x": 300.0, "position_y": 240.0},
    )
    assert node_b.status_code == 201
    node_b_id = node_b.json()["id"]

    # Still only 1 InfrastructureComponent record exists!
    assert client.get("/api/v1/components").json()["total"] == 1
    detail = client.get(f"/api/v1/components/{comp_id}").json()
    assert {ref["diagram_id"] for ref in detail["diagrams"]} == {diag_a, diag_b}

    # 3. Update component name and primary IP -> BOTH diagrams immediately reflect changes
    assert (
        client.patch(
            f"/api/v1/components/{comp_id}",
            json={"name": "SHARED-APP-PROD", "component_type": "web_server"},
        ).status_code
        == 200
    )
    new_ip = client.post(
        f"/api/v1/components/{comp_id}/ip-addresses",
        json={"address": "10.20.1.99", "label": "vip", "is_primary": True},
    ).json()
    assert new_ip["is_primary"] is True

    reloaded_a = client.get(f"/api/v1/diagrams/{diag_a}").json()
    reloaded_b = client.get(f"/api/v1/diagrams/{diag_b}").json()
    assert reloaded_a["nodes"][0]["component"]["name"] == "SHARED-APP-PROD"
    assert reloaded_a["nodes"][0]["component"]["primary_ip"] == "10.20.1.99"
    assert reloaded_b["nodes"][0]["component"]["name"] == "SHARED-APP-PROD"
    assert reloaded_b["nodes"][0]["component"]["primary_ip"] == "10.20.1.99"

    # 4. Move node A & set diagram-only custom_label -> Diagram B position & Inventory name unaffected!
    save_a = client.put(
        f"/api/v1/diagrams/{diag_a}/content",
        json={
            "viewport": {"x": 0, "y": 0, "zoom": 1},
            "nodes": [
                {
                    "id": node_a_id,
                    "component_id": comp_id,
                    "label": "SHARED-APP-01",
                    "custom_label": "Frontend Tier Alias",
                    "visual_type": "generic_server",
                    "position_x": 520.0,
                    "position_y": 410.0,
                    "width": 240.0,
                    "height": 96.0,
                    "style_data": {"border_color": "#0284c7"},
                }
            ],
            "edges": [],
            "annotations": [],
        },
    )
    assert save_a.status_code == 200

    check_b = client.get(f"/api/v1/diagrams/{diag_b}").json()
    assert check_b["nodes"][0]["position_x"] == 300.0
    assert check_b["nodes"][0]["position_y"] == 240.0
    assert check_b["nodes"][0]["custom_label"] is None
    assert client.get(f"/api/v1/components/{comp_id}").json()["name"] == "SHARED-APP-PROD"

    # 5. Archive component -> existing diagram links preserved, new placements blocked
    archived = client.post(f"/api/v1/components/{comp_id}/archive")
    assert archived.status_code == 200
    assert archived.json()["status"] == "archived"
    assert archived.json()["archived_at"] is not None

    diag_a_archived = client.get(f"/api/v1/diagrams/{diag_a}").json()
    assert diag_a_archived["nodes"][0]["component"]["status"] == "archived"
    assert len(diag_a_archived["nodes"][0]["component"]["ip_addresses"]) == 3

    diag_c = client.post("/api/v1/diagrams", json={"name": "Diagram C", "environment": "production"}).json()["id"]
    blocked = client.post(
        f"/api/v1/diagrams/{diag_c}/nodes",
        json={"existing_component_id": comp_id, "position_x": 50.0, "position_y": 50.0},
    )
    assert blocked.status_code == 409
    assert blocked.json()["error"]["code"] == "ARCHIVED_COMPONENT_NOT_ALLOWED"

    # Saving existing Diagram A while it still references the archived component remains allowed
    resave_archived = client.put(
        f"/api/v1/diagrams/{diag_a}/content",
        json={
            "viewport": {"x": 0, "y": 0, "zoom": 1},
            "nodes": [
                {
                    "id": node_a_id,
                    "component_id": comp_id,
                    "label": "SHARED-APP-01",
                    "custom_label": "Frontend Tier Alias",
                    "visual_type": "generic_server",
                    "position_x": 550.0,
                    "position_y": 420.0,
                    "width": 240.0,
                    "height": 96.0,
                    "style_data": {},
                }
            ],
            "edges": [],
            "annotations": [],
        },
    )
    assert resave_archived.status_code == 200

    # 6. Restore component -> active again across diagrams & eligible for new placement
    restored = client.post(f"/api/v1/components/{comp_id}/restore")
    assert restored.status_code == 200
    assert restored.json()["status"] == "active"
    assert restored.json()["archived_at"] is None
    assert client.get(f"/api/v1/diagrams/{diag_a}").json()["nodes"][0]["component"]["status"] == "active"

    # 7. Deleting Diagram B does NOT delete the InfrastructureComponent
    assert client.delete(f"/api/v1/diagrams/{diag_b}").status_code == 204
    comp_after_diag_delete = client.get(f"/api/v1/components/{comp_id}").json()
    assert comp_after_diag_delete["id"] == comp_id
    assert [ref["diagram_id"] for ref in comp_after_diag_delete["diagrams"]] == [diag_a]
    assert node_b_id not in [ref["node_id"] for ref in comp_after_diag_delete["diagrams"]]


def test_create_component_from_canvas_atomic_and_link_unlink_node(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    diag_id = client.post("/api/v1/diagrams", json={"name": "Canvas Creation", "environment": "unspecified"}).json()["id"]

    # 1. Create new component and place node atomically via POST /diagrams/{id}/nodes
    created_node = client.post(
        f"/api/v1/diagrams/{diag_id}/nodes",
        json={
            "new_component": {
                "name": "CACHE-01",
                "component_type": "cache_server",
                "environment": "production",
                "ip_addresses": [{"address": "10.30.0.5", "is_primary": True}],
            },
            "position_x": 180.0,
            "position_y": 160.0,
        },
    )
    assert created_node.status_code == 201
    node_data = created_node.json()
    assert node_data["component_id"] is not None
    assert node_data["component"]["name"] == "CACHE-01"
    assert node_data["component"]["primary_ip"] == "10.30.0.5"
    comp_id = node_data["component_id"]

    # 2. Unlink component -> node stays at same position/size, component stays in inventory
    unlinked = client.patch(
        f"/api/v1/diagrams/{diag_id}/nodes/{node_data['id']}/component",
        json={"component_id": None},
    )
    assert unlinked.status_code == 200
    assert unlinked.json()["component_id"] is None
    assert unlinked.json()["component"] is None
    assert unlinked.json()["position_x"] == 180.0
    assert client.get(f"/api/v1/components/{comp_id}").status_code == 200

    # 3. Re-link existing visual node back to component
    relinked = client.patch(
        f"/api/v1/diagrams/{diag_id}/nodes/{node_data['id']}/component",
        json={"component_id": comp_id},
    )
    assert relinked.status_code == 200
    assert relinked.json()["component_id"] == comp_id
    assert relinked.json()["component"]["name"] == "CACHE-01"

    # 4. Atomic rollback check: if commit fails during create-from-canvas, no orphan component is persisted
    def _fail_commit(self: Session) -> None:
        raise OperationalError("COMMIT", {}, Exception("simulated failure"))

    monkeypatch.setattr(Session, "commit", _fail_commit)
    fail_res = client.post(
        f"/api/v1/diagrams/{diag_id}/nodes",
        json={
            "new_component": {
                "name": "SHOULD-ROLLBACK",
                "component_type": "router",
                "environment": "testing",
            },
            "position_x": 400.0,
            "position_y": 200.0,
        },
    )
    assert fail_res.status_code == 500
    monkeypatch.undo()

    all_comps = client.get("/api/v1/components", params={"status": "all"}).json()
    assert all(c["name"] != "SHOULD-ROLLBACK" for c in all_comps["items"])


def test_phase1_to_phase2_migration_preserves_existing_phase1_diagrams(tmp_path: Path) -> None:
    db_file = tmp_path / "phase1_upgrade.db"
    db_url = f"sqlite:///{db_file.as_posix()}"

    alembic_cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)

    # Start at Phase 1 revision (20261222_0002) and insert existing Phase 1 data
    command.upgrade(alembic_cfg, "20261222_0002")

    settings = Settings(environment="testing", database_url=db_url, _env_file=None)
    engine = build_engine(settings)
    now = datetime.now(timezone.utc).isoformat()
    try:
        with engine.begin() as conn:
            conn.execute(
                text(
                    "INSERT INTO diagrams (id, name, description, viewport_x, viewport_y, viewport_zoom, created_at, updated_at) "
                    "VALUES ('diag_p1', 'Legacy Phase 1 Diagram', NULL, 0.0, 0.0, 1.0, :now, :now)"
                ),
                {"now": now},
            )
            conn.execute(
                text(
                    "INSERT INTO diagram_nodes (id, diagram_id, component_id, label, visual_type, position_x, position_y, width, height, style_data, created_at, updated_at) "
                    "VALUES ('node_p1', 'diag_p1', NULL, 'Unlinked Visual Box', 'generic_server', 120.0, 80.0, 180.0, 72.0, '{}', :now, :now)"
                ),
                {"now": now},
            )
    finally:
        engine.dispose()

    # Upgrade to Phase 2 head (20261222_0003) and verify Phase 1 diagram + unlinked node remain intact
    command.upgrade(alembic_cfg, "head")
    app = create_app(settings)
    with TestClient(app) as local_client:
        res = local_client.get("/api/v1/diagrams/diag_p1")
        assert res.status_code == 200
        body = res.json()
        assert body["name"] == "Legacy Phase 1 Diagram"
        assert len(body["nodes"]) == 1
        assert body["nodes"][0]["id"] == "node_p1"
        assert body["nodes"][0]["component_id"] is None
        assert body["nodes"][0]["component"] is None
        assert body["nodes"][0]["custom_label"] is None


def test_preproduction_environment_and_smart_add_batch_create(client: TestClient) -> None:
    # Smart Add creates multiple similar servers in PreProduction atomically
    res = client.post(
        "/api/v1/components/smart-add",
        json={
            "component_type": "application_server",
            "environment": "preproduction",
            "purpose": "API Worker Pool",
            "operating_system": "RHEL 9.4",
            "cpu_cores": 8,
            "memory_gb": 32,
            "storage_gb": 500,
            "owner": "Platform Ops",
            "items": [
                {"name": "APP-PREPROD-01", "hostname": "app-preprod-01.corp.local", "ip_address": "10.20.1.11"},
                {"name": "APP-PREPROD-02", "hostname": "app-preprod-02.corp.local", "ip_address": "10.20.1.12"},
                {"name": "APP-PREPROD-03", "hostname": "app-preprod-03.corp.local", "ip_address": "10.20.1.13"},
            ],
        },
    )
    assert res.status_code == 201
    body = res.json()
    assert body["created_count"] == 3
    assert [item["primary_ip"] for item in body["items"]] == [
        "10.20.1.11",
        "10.20.1.12",
        "10.20.1.13",
    ]
    assert all(item["environment"] == "preproduction" for item in body["items"])

    # Verify filter by environment=preproduction returns all 3 servers
    filtered = client.get("/api/v1/components", params={"environment": "preproduction"}).json()
    assert filtered["total"] == 3

    # Verify invalid IP rejects the whole batch cleanly without partial creation
    bad_res = client.post(
        "/api/v1/components/smart-add",
        json={
            "component_type": "application_server",
            "environment": "preproduction",
            "items": [
                {"name": "BAD-BATCH-01", "ip_address": "10.20.1.20"},
                {"name": "BAD-BATCH-02", "ip_address": "999.999.1.1"},
            ],
        },
    )
    assert bad_res.status_code == 422
    assert client.get("/api/v1/components", params={"environment": "preproduction"}).json()["total"] == 3


def test_permanent_delete_only_allowed_for_archived_components_zones_and_connections(
    client: TestClient,
) -> None:
    # Create zone, two components, and a connection
    z_id = client.post(
        "/api/v1/zones",
        json={"name": "Temp Zone", "zone_type": "dmz", "environment": "testing"},
    ).json()["id"]
    c1_id = client.post(
        "/api/v1/components",
        json={"name": "DEL-SRV-01", "component_type": "application_server", "environment": "testing", "zone_id": z_id},
    ).json()["id"]
    c2_id = client.post(
        "/api/v1/components",
        json={"name": "DEL-DB-01", "component_type": "database_server", "environment": "testing", "zone_id": z_id},
    ).json()["id"]
    conn_id = client.post(
        "/api/v1/connections",
        json={
            "name": "Temp Link",
            "source_component_id": c1_id,
            "destination_component_id": c2_id,
            "ports": [{"protocol": "tcp", "port": 5432}],
        },
    ).json()["id"]

    # Active items CANNOT be permanently deleted
    assert client.delete(f"/api/v1/components/{c1_id}").status_code == 400
    assert client.delete(f"/api/v1/zones/{z_id}").status_code == 400
    assert client.delete(f"/api/v1/connections/{conn_id}").status_code == 400

    # Archived component with an ACTIVE connection is blocked with 409
    client.post(f"/api/v1/components/{c1_id}/archive")
    assert client.delete(f"/api/v1/components/{c1_id}").status_code == 409

    # Archive connection -> delete connection permanently succeeds (204)
    client.post(f"/api/v1/connections/{conn_id}/archive")
    assert client.delete(f"/api/v1/connections/{conn_id}").status_code == 204
    assert client.get(f"/api/v1/connections/{conn_id}").status_code == 404

    # Now archived component can be permanently deleted (204)
    assert client.delete(f"/api/v1/components/{c1_id}").status_code == 204
    assert client.get(f"/api/v1/components/{c1_id}").status_code == 404

    # Archive zone -> permanently deleting zone unassigns remaining component cleanly
    client.post(f"/api/v1/zones/{z_id}/archive")
    assert client.delete(f"/api/v1/zones/{z_id}").status_code == 204
    assert client.get(f"/api/v1/zones/{z_id}").status_code == 404
    assert client.get(f"/api/v1/components/{c2_id}").json()["zone_id"] is None


def test_ip_conflict_soft_warning_check_endpoint(client: TestClient) -> None:
    prod_comp = client.post(
        "/api/v1/components",
        json={
            "name": "PROD-API-01",
            "component_type": "application_server",
            "environment": "production",
            "ip_addresses": [{"address": "10.50.1.10", "is_primary": True}],
        },
    )
    assert prod_comp.status_code == 201
    prod_id = prod_comp.json()["id"]

    # 1. Same environment -> detects conflict
    res_same = client.post(
        "/api/v1/components/check-ip-conflicts",
        json={"environment": "production", "addresses": ["10.50.1.10"]},
    )
    assert res_same.status_code == 200
    assert len(res_same.json()["conflicts"]) == 1
    assert res_same.json()["conflicts"][0]["component_name"] == "PROD-API-01"

    # 2. Excluding self (Edit mode) -> no conflict
    res_self = client.post(
        "/api/v1/components/check-ip-conflicts",
        json={
            "environment": "production",
            "addresses": ["10.50.1.10"],
            "exclude_component_id": prod_id,
        },
    )
    assert res_self.status_code == 200
    assert res_self.json()["conflicts"] == []

    # 3. Different environment -> no conflict
    res_diff_env = client.post(
        "/api/v1/components/check-ip-conflicts",
        json={"environment": "staging", "addresses": ["10.50.1.10"]},
    )
    assert res_diff_env.status_code == 200
    assert res_diff_env.json()["conflicts"] == []

    # 4. Archived component -> no conflict
    client.post(f"/api/v1/components/{prod_id}/archive")
    res_archived = client.post(
        "/api/v1/components/check-ip-conflicts",
        json={"environment": "production", "addresses": ["10.50.1.10"]},
    )
    assert res_archived.status_code == 200
    assert res_archived.json()["conflicts"] == []
