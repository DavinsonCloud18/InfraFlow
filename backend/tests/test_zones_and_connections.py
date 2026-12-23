from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.core.config import Settings
from app.database.session import build_engine
from app.main import create_app

BACKEND_DIR = Path(__file__).resolve().parents[1]


def _create_component(
    client: TestClient,
    *,
    name: str,
    environment: str = "production",
    component_type: str = "application_server",
    zone_id: str | None = None,
    ip: str | None = None,
) -> dict:
    payload: dict = {
        "name": name,
        "component_type": component_type,
        "environment": environment,
        "zone_id": zone_id,
    }
    if ip:
        payload["ip_addresses"] = [{"address": ip, "is_primary": True}]
    res = client.post("/api/v1/components", json=payload)
    assert res.status_code == 201, res.text
    return res.json()


def test_zone_crud_duplicate_validation_environment_consistency_and_archival(
    client: TestClient,
) -> None:
    prod_db_zone = client.post(
        "/api/v1/zones",
        json={
            "name": "Database Zone",
            "zone_type": "database",
            "environment": "production",
            "description": "Primary DB tier",
            "color": "#7c3aed",
        },
    )
    assert prod_db_zone.status_code == 201
    zone_id = prod_db_zone.json()["id"]

    # Case-insensitive duplicate zone name in SAME environment rejected
    dup = client.post(
        "/api/v1/zones",
        json={
            "name": "database zone",
            "zone_type": "database",
            "environment": "production",
        },
    )
    assert dup.status_code == 409
    assert dup.json()["error"]["code"] == "DUPLICATE_ZONE_NAME"

    # Same zone name in a DIFFERENT environment is allowed
    stg_db_zone = client.post(
        "/api/v1/zones",
        json={
            "name": "Database Zone",
            "zone_type": "database",
            "environment": "staging",
        },
    )
    assert stg_db_zone.status_code == 201

    # Assign Production component to Production zone -> OK
    prod_comp = _create_component(
        client,
        name="DB-PROD-01",
        environment="production",
        component_type="database_server",
        zone_id=zone_id,
    )
    assert prod_comp["zone_id"] == zone_id
    assert prod_comp["zone_name"] == "Database Zone"

    # Cross-environment assignment rejected (Staging component -> Production zone)
    mismatch = client.post(
        "/api/v1/components",
        json={
            "name": "DB-STG-01",
            "component_type": "database_server",
            "environment": "staging",
            "zone_id": zone_id,
        },
    )
    assert mismatch.status_code == 422
    assert mismatch.json()["error"]["code"] == "ZONE_ENVIRONMENT_MISMATCH"

    # Changing zone environment while components are assigned is blocked
    env_change = client.put(
        f"/api/v1/zones/{zone_id}",
        json={
            "name": "Database Zone",
            "zone_type": "database",
            "environment": "development",
        },
    )
    assert env_change.status_code == 409
    assert env_change.json()["error"]["code"] == "ZONE_ENVIRONMENT_CONFLICT"

    # Archive zone preserves component assignment, blocks new assignments, and supports restore
    archived = client.post(f"/api/v1/zones/{zone_id}/archive")
    assert archived.status_code == 200
    assert archived.json()["status"] == "archived"

    assigned_list = client.get(f"/api/v1/zones/{zone_id}/components").json()
    assert [c["id"] for c in assigned_list] == [prod_comp["id"]]

    new_assign_archived = client.post(
        "/api/v1/components",
        json={
            "name": "DB-PROD-02",
            "component_type": "database_server",
            "environment": "production",
            "zone_id": zone_id,
        },
    )
    assert new_assign_archived.status_code == 409
    assert new_assign_archived.json()["error"]["code"] == "ARCHIVED_ZONE_NOT_ALLOWED"

    restored = client.post(f"/api/v1/zones/{zone_id}/restore")
    assert restored.status_code == 200
    assert restored.json()["status"] == "active"


def test_connection_directional_multi_port_validation_and_archival(client: TestClient) -> None:
    app_comp = _create_component(client, name="APP-01", environment="production", ip="10.10.1.10")
    db_comp = _create_component(
        client,
        name="DB-01",
        environment="production",
        component_type="database_server",
        ip="10.10.2.20",
    )
    stg_comp = _create_component(client, name="APP-STG", environment="staging", ip="10.20.1.10")

    # 1. One connection with MULTIPLE protocol/port definitions (TCP:5432, TCP:6432, ICMP)
    conn_res = client.post(
        "/api/v1/connections",
        json={
            "name": "App to Primary DB",
            "source_component_id": app_comp["id"],
            "destination_component_id": db_comp["id"],
            "purpose": "Transactional queries and pooling",
            "ports": [
                {"protocol": "tcp", "port": 5432, "description": "PostgreSQL"},
                {"protocol": "tcp", "port": 6432, "description": "PgBouncer Pooler"},
                {"protocol": "icmp", "port": None, "description": "Reachability check"},
            ],
        },
    )
    assert conn_res.status_code == 201
    conn = conn_res.json()
    assert len(conn["ports"]) == 3
    assert conn["source_component"]["id"] == app_comp["id"]
    assert conn["destination_component"]["id"] == db_comp["id"]
    assert conn["requires_attention"] is False

    # 2. Reverse direction (DB -> APP) is allowed, while duplicate same-direction active connection is rejected (409)
    reverse_res = client.post(
        "/api/v1/connections",
        json={
            "name": "DB Webhook Callback",
            "source_component_id": db_comp["id"],
            "destination_component_id": app_comp["id"],
            "ports": [{"protocol": "tcp", "port": 8080, "description": "Callback"}],
        },
    )
    assert reverse_res.status_code == 201

    second_same_dir = client.post(
        "/api/v1/connections",
        json={
            "name": "Metrics Scrape",
            "source_component_id": app_comp["id"],
            "destination_component_id": db_comp["id"],
            "ports": [{"protocol": "tcp", "port": 9100, "description": "Node exporter"}],
        },
    )
    assert second_same_dir.status_code == 409
    assert second_same_dir.json()["error"]["code"] == "DUPLICATE_CONNECTION"

    # 3. Search by IP & filter by protocol + port
    by_port = client.get(
        "/api/v1/connections",
        params={"protocol": "tcp", "port": 6432, "search": "10.10.2.20"},
    ).json()
    assert by_port["total"] == 1
    assert by_port["items"][0]["id"] == conn["id"]

    # 4. Validation rejections: self-connection, cross-environment, missing TCP port, ICMP with port, dup port
    assert (
        client.post(
            "/api/v1/connections",
            json={
                "source_component_id": app_comp["id"],
                "destination_component_id": app_comp["id"],
                "ports": [{"protocol": "tcp", "port": 443}],
            },
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/connections",
            json={
                "source_component_id": app_comp["id"],
                "destination_component_id": stg_comp["id"],
                "ports": [{"protocol": "tcp", "port": 443}],
            },
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/connections",
            json={
                "source_component_id": app_comp["id"],
                "destination_component_id": db_comp["id"],
                "ports": [{"protocol": "tcp", "port": None}],
            },
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/connections",
            json={
                "source_component_id": app_comp["id"],
                "destination_component_id": db_comp["id"],
                "ports": [{"protocol": "icmp", "port": 80}],
            },
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/connections",
            json={
                "source_component_id": app_comp["id"],
                "destination_component_id": db_comp["id"],
                "ports": [
                    {"protocol": "tcp", "port": 5432},
                    {"protocol": "tcp", "port": 5432},
                ],
            },
        ).status_code
        == 422
    )

    # 5. Archiving an endpoint component preserves connection & flags requires_attention=True
    assert client.post(f"/api/v1/components/{db_comp['id']}/archive").status_code == 200
    conn_after_comp_arch = client.get(f"/api/v1/connections/{conn['id']}").json()
    assert conn_after_comp_arch["status"] == "active"
    assert conn_after_comp_arch["requires_attention"] is True

    # Creating a NEW connection referencing the archived component is blocked
    blocked_new = client.post(
        "/api/v1/connections",
        json={
            "source_component_id": app_comp["id"],
            "destination_component_id": db_comp["id"],
            "ports": [{"protocol": "tcp", "port": 5433}],
        },
    )
    assert blocked_new.status_code == 409
    assert blocked_new.json()["error"]["code"] == "ARCHIVED_COMPONENT_NOT_ALLOWED"

    # 6. Archive & restore connection preserves all ports
    assert client.post(f"/api/v1/connections/{conn['id']}/archive").json()["status"] == "archived"
    restored = client.post(f"/api/v1/connections/{conn['id']}/restore").json()
    assert restored["status"] == "active"
    assert len(restored["ports"]) == 3


def test_diagram_zone_visual_separation_and_multi_diagram_connection_linking(
    client: TestClient,
) -> None:
    zone = client.post(
        "/api/v1/zones",
        json={"name": "App Tier", "zone_type": "application", "environment": "production"},
    ).json()
    app_comp = _create_component(client, name="APP-PROD-1", environment="production")
    db_comp = _create_component(
        client, name="DB-PROD-1", environment="production", component_type="database_server"
    )
    conn = client.post(
        "/api/v1/connections",
        json={
            "name": "Core DB Link",
            "source_component_id": app_comp["id"],
            "destination_component_id": db_comp["id"],
            "ports": [
                {"protocol": "tcp", "port": 5432, "description": "PG"},
                {"protocol": "tcp", "port": 6432, "description": "Pool"},
            ],
        },
    ).json()

    diag_a = client.post("/api/v1/diagrams", json={"name": "Topology A", "environment": "production"}).json()["id"]
    diag_b = client.post("/api/v1/diagrams", json={"name": "Topology B", "environment": "production"}).json()["id"]
    diag_c = client.post("/api/v1/diagrams", json={"name": "Topology C (Empty)", "environment": "production"}).json()["id"]

    # 1. Add SAME Zone to Diagram A and Diagram B with independent layouts
    dz_a = client.post(
        f"/api/v1/diagrams/{diag_a}/zones",
        json={"zone_id": zone["id"], "position_x": 50.0, "position_y": 60.0, "width": 500.0, "height": 320.0},
    )
    assert dz_a.status_code == 201
    dz_b = client.post(
        f"/api/v1/diagrams/{diag_b}/zones",
        json={"zone_id": zone["id"], "position_x": 200.0, "position_y": 180.0, "width": 360.0, "height": 220.0},
    )
    assert dz_b.status_code == 201
    assert client.get("/api/v1/zones").json()["total"] == 1

    # 2. Place components in Diagram A & B, visually group node in Diagram A -> component.zone_id stays NULL!
    node_a_app = client.post(
        f"/api/v1/diagrams/{diag_a}/nodes",
        json={"existing_component_id": app_comp["id"], "position_x": 100.0, "position_y": 120.0},
    ).json()
    node_a_db = client.post(
        f"/api/v1/diagrams/{diag_a}/nodes",
        json={"existing_component_id": db_comp["id"], "position_x": 380.0, "position_y": 120.0},
    ).json()
    client.post(
        f"/api/v1/diagrams/{diag_b}/nodes",
        json={"existing_component_id": app_comp["id"], "position_x": 100.0, "position_y": 120.0},
    )
    client.post(
        f"/api/v1/diagrams/{diag_b}/nodes",
        json={"existing_component_id": db_comp["id"], "position_x": 380.0, "position_y": 120.0},
    )

    grouped = client.patch(
        f"/api/v1/diagrams/{diag_a}/nodes/{node_a_app['id']}/zone",
        json={"diagram_zone_id": dz_a.json()["id"]},
    )
    assert grouped.status_code == 200
    assert grouped.json()["diagram_zone_id"] == dz_a.json()["id"]
    # CRITICAL RULE #1: Visual grouping must NOT mutate InfrastructureComponent.zone_id!
    assert client.get(f"/api/v1/components/{app_comp['id']}").json()["zone_id"] is None

    # Removing DiagramZone from Diagram A does NOT delete the Zone entity
    assert client.delete(f"/api/v1/diagrams/{diag_a}/zones/{dz_a.json()['id']}").status_code == 204
    assert client.get(f"/api/v1/zones/{zone['id']}").status_code == 200
    assert len(client.get(f"/api/v1/diagrams/{diag_b}").json()["zones"]) == 1

    # 3. Add SAME Connection to Diagram A & Diagram B (1 Connection -> multiple DiagramEdges)
    edge_a = client.post(
        f"/api/v1/diagrams/{diag_a}/connections",
        json={"existing_connection_id": conn["id"]},
    )
    assert edge_a.status_code == 201
    assert edge_a.json()["connection"]["id"] == conn["id"]
    assert len(edge_a.json()["connection"]["ports"]) == 2

    edge_b = client.post(
        f"/api/v1/diagrams/{diag_b}/connections",
        json={"existing_connection_id": conn["id"]},
    )
    assert edge_b.status_code == 201
    assert client.get("/api/v1/connections").json()["total"] == 1

    # Missing endpoint nodes in Diagram C -> rejected cleanly with 422 MISSING_ENDPOINT_NODES
    missing_ep = client.post(
        f"/api/v1/diagrams/{diag_c}/connections",
        json={"existing_connection_id": conn["id"]},
    )
    assert missing_ep.status_code == 422
    assert missing_ep.json()["error"]["code"] == "MISSING_ENDPOINT_NODES"

    # 4. Unlink edge in Diagram A -> edge remains as generic visual edge, Connection stays intact!
    unlinked = client.patch(
        f"/api/v1/diagrams/{diag_a}/edges/{edge_a.json()['id']}/connection",
        json={"connection_id": None},
    )
    assert unlinked.status_code == 200
    assert unlinked.json()["connection_id"] is None
    assert unlinked.json()["connection"] is None
    assert client.get(f"/api/v1/connections/{conn['id']}").status_code == 200

    # Re-link existing generic visual edge back to the Connection
    relinked = client.patch(
        f"/api/v1/diagrams/{diag_a}/edges/{edge_a.json()['id']}/connection",
        json={"connection_id": conn["id"]},
    )
    assert relinked.status_code == 200
    assert relinked.json()["connection_id"] == conn["id"]
    assert relinked.json()["source_node_id"] == node_a_app["id"]
    assert relinked.json()["target_node_id"] == node_a_db["id"]


def test_phase2_to_phase3_migration_preserves_existing_data(tmp_path: Path) -> None:
    db_file = tmp_path / "phase2_upgrade.db"
    db_url = f"sqlite:///{db_file.as_posix()}"

    alembic_cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)

    # Start at Phase 2 revision (20261222_0003) and seed Phase 2 data
    command.upgrade(alembic_cfg, "20261222_0003")

    settings = Settings(environment="testing", database_url=db_url, _env_file=None)
    engine = build_engine(settings)
    now = datetime.now(timezone.utc).isoformat()
    try:
        with engine.begin() as conn:
            conn.execute(
                text(
                    "INSERT INTO infrastructure_components (id, name, component_type, environment, status, created_at, updated_at) "
                    "VALUES ('comp_p2', 'Legacy P2 Server', 'application_server', 'production', 'active', :now, :now)"
                ),
                {"now": now},
            )
            conn.execute(
                text(
                    "INSERT INTO diagrams (id, name, viewport_x, viewport_y, viewport_zoom, created_at, updated_at) "
                    "VALUES ('diag_p2', 'Legacy P2 Diagram', 0.0, 0.0, 1.0, :now, :now)"
                ),
                {"now": now},
            )
            conn.execute(
                text(
                    "INSERT INTO diagram_nodes (id, diagram_id, component_id, label, visual_type, position_x, position_y, width, height, style_data, created_at, updated_at) "
                    "VALUES ('node_p2', 'diag_p2', 'comp_p2', 'Legacy P2 Server', 'generic_server', 100.0, 100.0, 180.0, 74.0, '{}', :now, :now)"
                ),
                {"now": now},
            )
    finally:
        engine.dispose()

    # Upgrade to Phase 3 head (20261222_0004) and verify all Phase 2 data loads cleanly
    command.upgrade(alembic_cfg, "head")
    app = create_app(settings)
    with TestClient(app) as local_client:
        comp_res = local_client.get("/api/v1/components/comp_p2")
        assert comp_res.status_code == 200
        assert comp_res.json()["zone_id"] is None

        diag_res = local_client.get("/api/v1/diagrams/diag_p2")
        assert diag_res.status_code == 200
        assert diag_res.json()["zones"] == []
        assert diag_res.json()["nodes"][0]["diagram_zone_id"] is None
        assert diag_res.json()["nodes"][0]["component"]["name"] == "Legacy P2 Server"


def test_duplicate_active_directional_connection_rejected_while_reverse_allowed(
    client: TestClient,
) -> None:
    c1 = client.post(
        "/api/v1/components",
        json={"name": "APP-DUP-01", "component_type": "application_server", "environment": "production"},
    ).json()["id"]
    c2 = client.post(
        "/api/v1/components",
        json={"name": "DB-DUP-01", "component_type": "database_server", "environment": "production"},
    ).json()["id"]

    # First A -> B succeeds
    first = client.post(
        "/api/v1/connections",
        json={
            "name": "Primary DB Link",
            "source_component_id": c1,
            "destination_component_id": c2,
            "ports": [{"protocol": "tcp", "port": 5432}],
        },
    )
    assert first.status_code == 201
    first_id = first.json()["id"]

    # Duplicate active A -> B is rejected with 409 DUPLICATE_CONNECTION
    dup = client.post(
        "/api/v1/connections",
        json={
            "name": "Duplicate DB Link",
            "source_component_id": c1,
            "destination_component_id": c2,
            "ports": [{"protocol": "tcp", "port": 6432}],
        },
    )
    assert dup.status_code == 409
    assert dup.json()["error"]["code"] == "DUPLICATE_CONNECTION"

    # Reverse direction B -> A is allowed
    rev = client.post(
        "/api/v1/connections",
        json={
            "name": "DB Callback",
            "source_component_id": c2,
            "destination_component_id": c1,
            "ports": [{"protocol": "tcp", "port": 8080}],
        },
    )
    assert rev.status_code == 201

    # Archiving A -> B allows creating a new A -> B, and restoring the old archived one is rejected (409)
    assert client.post(f"/api/v1/connections/{first_id}/archive").status_code == 200
    replacement = client.post(
        "/api/v1/connections",
        json={
            "name": "Replacement DB Link",
            "source_component_id": c1,
            "destination_component_id": c2,
            "ports": [{"protocol": "tcp", "port": 5432}],
        },
    )
    assert replacement.status_code == 201
    restore_conflict = client.post(f"/api/v1/connections/{first_id}/restore")
    assert restore_conflict.status_code == 409
    assert restore_conflict.json()["error"]["code"] == "DUPLICATE_CONNECTION"
