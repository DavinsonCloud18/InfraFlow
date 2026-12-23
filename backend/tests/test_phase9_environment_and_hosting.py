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


def test_environment_isolation_and_topology_environment_lock(client: TestClient) -> None:
    # 1. Creating a topology without environment is rejected (422)
    no_env = client.post("/api/v1/diagrams", json={"name": "Missing Env Diagram"})
    assert no_env.status_code == 422

    # 2. Create Production and Staging topologies, components, and zones
    prod_diag = client.post(
        "/api/v1/diagrams",
        json={"name": "Prod Topology", "environment": "production"},
    )
    assert prod_diag.status_code == 201
    prod_diag_id = prod_diag.json()["id"]
    assert prod_diag.json()["environment"] == "production"

    prod_comp = client.post(
        "/api/v1/components",
        json={"name": "APP-PROD-01", "component_type": "application_server", "environment": "production"},
    ).json()
    stg_comp = client.post(
        "/api/v1/components",
        json={"name": "APP-STG-01", "component_type": "application_server", "environment": "staging"},
    ).json()
    stg_zone = client.post(
        "/api/v1/zones",
        json={"name": "Staging DMZ", "zone_type": "dmz", "environment": "staging"},
    ).json()

    # 3. Direct API request attempting to attach Staging component to Production topology is REJECTED
    bad_node = client.post(
        f"/api/v1/diagrams/{prod_diag_id}/nodes",
        json={"existing_component_id": stg_comp["id"], "position_x": 100.0, "position_y": 100.0},
    )
    assert bad_node.status_code == 422
    assert bad_node.json()["error"]["code"] == "ENVIRONMENT_MISMATCH"

    # 4. Direct API request attempting to attach Staging zone to Production topology is REJECTED
    bad_zone = client.post(
        f"/api/v1/diagrams/{prod_diag_id}/zones",
        json={"zone_id": stg_zone["id"], "position_x": 50.0, "position_y": 50.0},
    )
    assert bad_zone.status_code == 422
    assert bad_zone.json()["error"]["code"] == "ENVIRONMENT_MISMATCH"

    # 5. Cross-environment Connection is REJECTED
    bad_conn = client.post(
        "/api/v1/connections",
        json={
            "name": "Cross Env Bad",
            "source_component_id": prod_comp["id"],
            "destination_component_id": stg_comp["id"],
            "ports": [{"protocol": "tcp", "port": 443}],
        },
    )
    assert bad_conn.status_code == 422
    assert bad_conn.json()["error"]["code"] == "ENVIRONMENT_MISMATCH"

    # 6. Production component succeeds on Production topology, then changing topology env to Staging is REJECTED
    ok_node = client.post(
        f"/api/v1/diagrams/{prod_diag_id}/nodes",
        json={"existing_component_id": prod_comp["id"], "position_x": 120.0, "position_y": 120.0},
    )
    assert ok_node.status_code == 201

    change_fail = client.post(
        f"/api/v1/diagrams/{prod_diag_id}/environment",
        json={"environment": "staging"},
    )
    assert change_fail.status_code == 422
    assert change_fail.json()["error"]["code"] == "ENVIRONMENT_CHANGE_CONFLICT"


def test_multi_environment_assignments_and_unambiguous_connections(client: TestClient) -> None:
    # Create shared component and DB component initially in production
    shared_app = client.post(
        "/api/v1/components",
        json={"name": "SHARED-GATEWAY", "component_type": "reverse_proxy", "environment": "production"},
    ).json()
    shared_db = client.post(
        "/api/v1/components",
        json={"name": "SHARED-LEDGER", "component_type": "database_server", "environment": "production"},
    ).json()

    # Add staging assignment to both components
    a_app_stg = client.post(
        f"/api/v1/components/{shared_app['id']}/assignments",
        json={"environment": "staging", "owner": "Staging Ops"},
    )
    assert a_app_stg.status_code == 201
    stg_asgn_id = a_app_stg.json()["id"]

    # Duplicate active assignment for staging is rejected (409)
    dup_asgn = client.post(
        f"/api/v1/components/{shared_app['id']}/assignments",
        json={"environment": "staging"},
    )
    assert dup_asgn.status_code == 409
    assert dup_asgn.json()["error"]["code"] == "DUPLICATE_ENVIRONMENT_ASSIGNMENT"

    a_db_stg = client.post(
        f"/api/v1/components/{shared_db['id']}/assignments",
        json={"environment": "staging"},
    )
    assert a_db_stg.status_code == 201

    # Add environment-specific IP to the staging assignment
    ip_stg = client.post(
        f"/api/v1/components/{shared_app['id']}/ip-addresses",
        json={"address": "10.99.1.10", "environment_assignment_id": stg_asgn_id, "is_primary": True},
    )
    assert ip_stg.status_code == 201
    assert ip_stg.json()["environment_assignment_id"] == stg_asgn_id

    # Both components share production & staging -> Connection without environment is AMBIGUOUS (422)
    ambig = client.post(
        "/api/v1/connections",
        json={
            "name": "Ambiguous Link",
            "source_component_id": shared_app["id"],
            "destination_component_id": shared_db["id"],
            "ports": [{"protocol": "tcp", "port": 5432}],
        },
    )
    assert ambig.status_code == 422
    assert ambig.json()["error"]["code"] == "AMBIGUOUS_ENVIRONMENT_ASSIGNMENT"

    # Specifying environment explicitly resolves the exact assignments cleanly in BOTH environments
    c_prod = client.post(
        "/api/v1/connections",
        json={
            "name": "Prod Gateway -> Ledger",
            "environment": "production",
            "source_component_id": shared_app["id"],
            "destination_component_id": shared_db["id"],
            "ports": [{"protocol": "tcp", "port": 5432}],
        },
    )
    assert c_prod.status_code == 201
    assert c_prod.json()["environment"] == "production"

    c_stg = client.post(
        "/api/v1/connections",
        json={
            "name": "Staging Gateway -> Ledger",
            "environment": "staging",
            "source_component_id": shared_app["id"],
            "destination_component_id": shared_db["id"],
            "ports": [{"protocol": "tcp", "port": 5432}],
        },
    )
    assert c_stg.status_code == 201
    assert c_stg.json()["environment"] == "staging"

    # Archiving staging assignment does NOT archive the underlying component
    arch_asgn = client.post(
        f"/api/v1/components/{shared_app['id']}/assignments/{stg_asgn_id}/archive"
    )
    assert arch_asgn.status_code == 200
    assert arch_asgn.json()["status"] == "archived"
    assert client.get(f"/api/v1/components/{shared_app['id']}").json()["status"] == "active"

    # Component no longer appears in staging filter, still appears in production filter
    stg_list = client.get("/api/v1/components", params={"environment": "staging"}).json()["items"]
    assert all(c["id"] != shared_app["id"] for c in stg_list)
    prod_list = client.get("/api/v1/components", params={"environment": "production"}).json()["items"]
    assert any(c["id"] == shared_app["id"] for c in prod_list)


def test_hosting_hierarchy_cycles_shared_machine_and_env_isolation(client: TestClient) -> None:
    pm = client.post(
        "/api/v1/components",
        json={"name": "PM-01", "component_type": "physical_machine", "environment": "production"},
    ).json()
    vm = client.post(
        "/api/v1/components",
        json={"name": "VM-01", "component_type": "virtual_machine", "environment": "production"},
    ).json()
    app_prod = client.post(
        "/api/v1/components",
        json={"name": "APP-PROD-01", "component_type": "application_server", "environment": "production"},
    ).json()
    app_stg = client.post(
        "/api/v1/components",
        json={"name": "APP-STG-01", "component_type": "application_server", "environment": "staging"},
    ).json()

    # PM-01 -> VM-01 -> APP-PROD-01 & APP-STG-01
    r1 = client.post(
        "/api/v1/hosting/relationships",
        json={"host_component_id": pm["id"], "hosted_component_id": vm["id"], "relationship_type": "physical"},
    )
    assert r1.status_code == 201
    r2 = client.post(
        "/api/v1/hosting/relationships",
        json={"host_component_id": vm["id"], "hosted_component_id": app_prod["id"], "relationship_type": "virtual"},
    )
    assert r2.status_code == 201
    r3 = client.post(
        "/api/v1/hosting/relationships",
        json={"host_component_id": vm["id"], "hosted_component_id": app_stg["id"], "relationship_type": "virtual"},
    )
    assert r3.status_code == 201

    # Self-hosting rejected (422)
    assert (
        client.post(
            "/api/v1/hosting/relationships",
            json={"host_component_id": pm["id"], "hosted_component_id": pm["id"], "relationship_type": "physical"},
        ).status_code
        == 422
    )

    # Multi-hop cycle (APP-PROD-01 -> PM-01) rejected (422 HOSTING_CYCLE_DETECTED)
    cycle = client.post(
        "/api/v1/hosting/relationships",
        json={"host_component_id": app_prod["id"], "hosted_component_id": pm["id"], "relationship_type": "logical"},
    )
    assert cycle.status_code == 422
    assert cycle.json()["error"]["code"] == "HOSTING_CYCLE_DETECTED"

    # Conflicting active primary host rejected (409 PRIMARY_HOST_CONFLICT)
    conflict = client.post(
        "/api/v1/hosting/relationships",
        json={"host_component_id": pm["id"], "hosted_component_id": app_prod["id"], "relationship_type": "physical"},
    )
    assert conflict.status_code == 409
    assert conflict.json()["error"]["code"] == "PRIMARY_HOST_CONFLICT"

    # Hosting relationships MUST NOT create Network Connections
    assert client.get("/api/v1/connections").json()["total"] == 0

    # Hierarchy for APP-PROD-01 shows VM-01 -> PM-01 and shared_across_environments=True
    h_prod = client.get(
        f"/api/v1/hosting/components/{app_prod['id']}/hierarchy",
        params={"environment": "production"},
    ).json()
    assert [a["name"] for a in h_prod["ancestors"]] == ["VM-01", "PM-01"]
    assert h_prod["shared_infrastructure"] is True
    assert h_prod["shared_across_environments"] is True

    # Environment-isolated hierarchy on VM-01 in production does NOT leak APP-STG-01!
    h_vm_prod = client.get(
        f"/api/v1/hosting/components/{vm['id']}/hierarchy",
        params={"environment": "production"},
    ).json()
    hosted_names = [c["name"] for c in h_vm_prod["direct_hosted_components"]]
    assert hosted_names == ["APP-PROD-01"]
    assert "APP-STG-01" not in hosted_names
    assert h_vm_prod["shared_across_environments"] is True


def test_migration_phase8_to_phase9_flags_mixed_environment_diagram_for_review(tmp_path: Path) -> None:
    db_file = tmp_path / "phase8_to_9.db"
    db_url = f"sqlite:///{db_file.as_posix()}"

    alembic_cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)

    # Upgrade to Phase 5/8 revision (20261222_0006) and seed a mixed-environment diagram
    command.upgrade(alembic_cfg, "20261222_0006")
    settings = Settings(environment="testing", database_url=db_url, _env_file=None)
    engine = build_engine(settings)
    now = datetime.now(timezone.utc).isoformat()
    try:
        with engine.begin() as conn:
            conn.execute(
                text(
                    "INSERT INTO infrastructure_components (id, name, component_type, environment, status, created_at, updated_at) "
                    "VALUES ('c_prod', 'PROD-1', 'application_server', 'production', 'active', :now, :now)"
                ),
                {"now": now},
            )
            conn.execute(
                text(
                    "INSERT INTO infrastructure_components (id, name, component_type, environment, status, created_at, updated_at) "
                    "VALUES ('c_stg', 'STG-1', 'application_server', 'staging', 'active', :now, :now)"
                ),
                {"now": now},
            )
            conn.execute(
                text(
                    "INSERT INTO diagrams (id, name, viewport_x, viewport_y, viewport_zoom, created_at, updated_at) "
                    "VALUES ('diag_mixed', 'Mixed Legacy Diagram', 0.0, 0.0, 1.0, :now, :now)"
                ),
                {"now": now},
            )
            conn.execute(
                text(
                    "INSERT INTO diagram_nodes (id, diagram_id, component_id, label, visual_type, position_x, position_y, width, height, style_data, created_at, updated_at) "
                    "VALUES ('n1', 'diag_mixed', 'c_prod', 'PROD-1', 'generic_server', 10.0, 10.0, 180.0, 74.0, '{}', :now, :now)"
                ),
                {"now": now},
            )
            conn.execute(
                text(
                    "INSERT INTO diagram_nodes (id, diagram_id, component_id, label, visual_type, position_x, position_y, width, height, style_data, created_at, updated_at) "
                    "VALUES ('n2', 'diag_mixed', 'c_stg', 'STG-1', 'generic_server', 300.0, 10.0, 180.0, 74.0, '{}', :now, :now)"
                ),
                {"now": now},
            )
    finally:
        engine.dispose()

    # Upgrade to Phase 9 head -> mixed diagram MUST be flagged environment_review_required=True
    command.upgrade(alembic_cfg, "head")
    app = create_app(settings)
    with TestClient(app) as c:
        d = c.get("/api/v1/diagrams/diag_mixed").json()
        assert d["environment"] == "unspecified"
        assert d["environment_review_required"] is True
        assert len(d["nodes"]) == 2
