from __future__ import annotations

import socket
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient


def test_dashboard_overview_counts_distributions_testing_rules_and_attention_items(
    client: TestClient,
) -> None:
    # 1. Create active Zone
    z_resp = client.post(
        "/api/v1/zones",
        json={
            "name": "Database Zone",
            "zone_type": "database",
            "environment": "production",
            "color": "#7c3aed",
        },
    )
    assert z_resp.status_code == 201
    zone_db = z_resp.json()

    # 2. Create 3 components:
    #    - APP-01 (no zone, has IP)
    #    - DB-01 (in Database Zone, has IP)
    #    - CACHE-NO-IP (no IP, no zone)
    #    - LEGACY-ARCHIVED (archived -> must be excluded from active counts)
    app_comp = client.post(
        "/api/v1/components",
        json={
            "name": "APP-DASH-01",
            "component_type": "application_server",
            "environment": "production",
            "hostname": "app-dash.internal",
            "ip_addresses": [{"address": "10.50.1.10", "is_primary": True}],
        },
    ).json()

    db_comp = client.post(
        "/api/v1/components",
        json={
            "name": "DB-DASH-01",
            "component_type": "database_server",
            "environment": "production",
            "hostname": "db-dash.internal",
            "zone_id": zone_db["id"],
            "ip_addresses": [{"address": "127.0.0.1", "is_primary": True}],
        },
    ).json()

    no_ip_comp = client.post(
        "/api/v1/components",
        json={
            "name": "CACHE-NO-IP",
            "component_type": "cache_server",
            "environment": "production",
        },
    ).json()

    archived_comp = client.post(
        "/api/v1/components",
        json={
            "name": "LEGACY-ARCHIVED",
            "component_type": "web_server",
            "environment": "production",
        },
    ).json()
    assert client.post(f"/api/v1/components/{archived_comp['id']}/archive").status_code == 200

    # 3. Create 2 Connections:
    #    - conn_indirect: 2 TCP ports; run a successful Local TCP test -> must count as UNTESTED + indirect_only (NOT verified!)
    #    - conn_failed: 1 TCP port; record Direct PAM FAILED test -> counts as FAILED + triggers error attention item
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as srv:
        srv.bind(("127.0.0.1", 0))
        srv.listen(1)
        open_port = srv.getsockname()[1]

        conn_indirect = client.post(
            "/api/v1/connections",
            json={
                "name": "APP to DB MultiPort",
                "source_component_id": app_comp["id"],
                "destination_component_id": db_comp["id"],
                "ports": [
                    {"protocol": "tcp", "port": open_port},
                    {"protocol": "tcp", "port": 6432},
                ],
            },
        ).json()
        p_open = next(p for p in conn_indirect["ports"] if p["port"] == open_port)

        local_test = client.post(
            "/api/v1/network-tests/local",
            json={
                "test_type": "TCP",
                "destination_ip": "127.0.0.1",
                "destination_port": open_port,
                "connection_id": conn_indirect["id"],
                "connection_port_id": p_open["id"],
            },
        )
        assert local_test.status_code == 201

    conn_failed = client.post(
        "/api/v1/connections",
        json={
            "name": "APP to Cache",
            "source_component_id": app_comp["id"],
            "destination_component_id": no_ip_comp["id"],
            "ports": [{"protocol": "tcp", "port": 6379}],
        },
    ).json()
    past_tested_at = (datetime.now(timezone.utc) - timedelta(days=2)).isoformat()
    pam_fail = client.post(
        "/api/v1/network-tests/pam",
        json={
            "test_type": "TCP",
            "execution_method": "PAM",
            "execution_origin": "APP-DASH-01",
            "execution_component_id": app_comp["id"],
            "connection_id": conn_failed["id"],
            "connection_port_id": conn_failed["ports"][0]["id"],
            "destination_ip": "10.50.9.9",
            "destination_port": 6379,
            "result": "FAILED",
            "tested_at": past_tested_at,
        },
    )
    assert pam_fail.status_code == 201

    # 4. Create an empty Diagram (triggers diagram_without_components attention item)
    diag = client.post(
        "/api/v1/diagrams",
        json={"name": "Empty Overview Diagram", "description": "Initial draft", "environment": "production"},
    ).json()

    # 5. Fetch authoritative Dashboard Overview
    resp = client.get("/api/v1/dashboard/overview")
    assert resp.status_code == 200, resp.text
    data = resp.json()

    counts = data["counts"]
    assert counts["total_components"] == 4
    assert counts["active_components"] == 3
    assert counts["archived_components"] == 1
    assert counts["active_zones"] == 1
    assert counts["active_connections"] == 2
    # Indirect Local test MUST NOT count as verified!
    assert counts["verified_connections"] == 0
    assert counts["failed_connections"] == 1
    assert counts["untested_connections"] == 1
    assert counts["indirect_only_connections"] == 1
    assert counts["total_diagrams"] == 1

    # Distributions exclude archived components
    type_counts = {d["key"]: d["count"] for d in data["components_by_type"]}
    assert "web_server" not in type_counts
    assert type_counts["application_server"] == 1
    assert type_counts["database_server"] == 1

    zone_counts = {d["label"]: d["count"] for d in data["components_by_zone"]}
    assert zone_counts["Database Zone"] == 1
    assert zone_counts["Unassigned"] == 2

    # Recent diagrams includes our diagram
    assert data["recent_diagrams"][0]["id"] == diag["id"]

    # Attention items detect failed connection, component without IP, unassigned zone, untested connection, empty diagram
    categories = {item["category"] for item in data["attention_items"]}
    assert "failed_connection" in categories
    assert "component_without_ip" in categories
    assert "component_without_zone" in categories
    assert "untested_connection" in categories
    assert "diagram_without_components" in categories

    # Untested connection reminder must NEVER have error severity
    untested_attn = next(
        i for i in data["attention_items"] if i["category"] == "untested_connection"
    )
    assert untested_attn["severity"] == "info"

    # Recent activity uses actual tested_at (2 days ago) for the PAM test, not created_at/updated_at
    pam_activity = next(
        a for a in data["recent_activity"] if a["id"] == f"test-{pam_fail.json()['id']}"
    )
    assert pam_activity["timestamp"].startswith(past_tested_at[:10])


def test_global_search_across_entities_and_archived_handling(client: TestClient) -> None:
    z = client.post(
        "/api/v1/zones",
        json={"name": "Payment DMZ", "zone_type": "dmz", "environment": "production"},
    ).json()
    c1 = client.post(
        "/api/v1/components",
        json={
            "name": "PAY-GATEWAY-01",
            "component_type": "reverse_proxy",
            "environment": "production",
            "hostname": "gw.payments.internal",
            "zone_id": z["id"],
            "ip_addresses": [{"address": "10.77.88.99", "is_primary": True}],
        },
    ).json()
    c2 = client.post(
        "/api/v1/components",
        json={
            "name": "PAY-LEDGER-01",
            "component_type": "database_server",
            "environment": "production",
            "ip_addresses": [{"address": "10.77.88.100", "is_primary": True}],
        },
    ).json()
    client.post(
        "/api/v1/connections",
        json={
            "name": "Gateway to Ledger",
            "source_component_id": c1["id"],
            "destination_component_id": c2["id"],
            "ports": [{"protocol": "tcp", "port": 5432}],
        },
    )
    client.post("/api/v1/diagrams", json={"name": "Payment Architecture", "environment": "production"})

    # Archive c2 to test include_archived toggle
    client.post(f"/api/v1/components/{c2['id']}/archive")

    # Search by IP address
    by_ip = client.get("/api/v1/search?q=10.77.88.99").json()
    assert any(i["entity_type"] == "component" and i["id"] == c1["id"] for i in by_ip["items"])

    # Search by hostname
    by_host = client.get("/api/v1/search?q=gw.payments.internal").json()
    assert any(i["entity_type"] == "component" and i["id"] == c1["id"] for i in by_host["items"])

    # Search by zone & diagram
    by_pay = client.get("/api/v1/search?q=Payment").json()
    types_found = {i["entity_type"] for i in by_pay["items"]}
    assert "zone" in types_found
    assert "diagram" in types_found

    # Search by connection port
    by_port = client.get("/api/v1/search?q=5432").json()
    assert any(i["entity_type"] == "connection" for i in by_port["items"])

    # Archived component excluded by default, included when include_archived=true
    archived_hidden = client.get("/api/v1/search?q=PAY-LEDGER-01").json()
    assert not any(i["id"] == c2["id"] for i in archived_hidden["items"])

    archived_shown = client.get("/api/v1/search?q=PAY-LEDGER-01&include_archived=true").json()
    assert any(i["id"] == c2["id"] for i in archived_shown["items"])

    # No-result behavior
    none_found = client.get("/api/v1/search?q=nonexistent-xyz-999").json()
    assert none_found["total"] == 0
    assert none_found["items"] == []
