from __future__ import annotations

import json

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.main import create_app


def _sample_content_payload() -> dict:
    return {
        "viewport": {"x": 45.5, "y": -20.0, "zoom": 1.25},
        "nodes": [
            {
                "id": "node_app_1",
                "component_id": None,
                "label": "App Server A",
                "visual_type": "generic_server",
                "position_x": 100.0,
                "position_y": 120.0,
                "width": 190.0,
                "height": 76.0,
                "style_data": {"border_color": "#2563eb", "background_color": "#ffffff"},
            },
            {
                "id": "node_db_1",
                "component_id": None,
                "label": "Database Primary",
                "visual_type": "generic_service",
                "position_x": 420.0,
                "position_y": 140.0,
                "width": 200.0,
                "height": 80.0,
                "style_data": {"border_color": "#7c3aed"},
            },
        ],
        "edges": [
            {
                "id": "edge_1",
                "connection_id": None,
                "source_node_id": "node_app_1",
                "target_node_id": "node_db_1",
                "label": "Primary Read/Write",
                "edge_type": "smoothstep",
                "animated": False,
                "style_data": {"stroke_color": "#475569", "stroke_width": 2.0, "stroke_style": "solid"},
            },
            {
                "id": "edge_2",
                "connection_id": None,
                "source_node_id": "node_app_1",
                "target_node_id": "node_db_1",
                "label": "Secondary Stream",
                "edge_type": "default",
                "animated": True,
                "style_data": {"stroke_color": "#0d9488", "stroke_width": 2.0, "stroke_style": "dashed"},
            },
        ],
        "annotations": [
            {
                "id": "ann_text_1",
                "annotation_type": "text",
                "position_x": 80.0,
                "position_y": 40.0,
                "width": 220.0,
                "height": 42.0,
                "content": "Core application flow",
                "style_data": {"text_color": "#0f172a", "font_size": 14},
                "z_index": 1,
            },
            {
                "id": "ann_rect_1",
                "annotation_type": "rectangle",
                "position_x": 60.0,
                "position_y": 90.0,
                "width": 600.0,
                "height": 220.0,
                "content": "Visual Group Box",
                "style_data": {"fill_color": "#dbeafe", "stroke_color": "#3b82f6", "opacity": 0.4},
                "z_index": 0,
            },
            {
                "id": "ann_ellipse_1",
                "annotation_type": "ellipse",
                "position_x": 380.0,
                "position_y": 240.0,
                "width": 120.0,
                "height": 70.0,
                "content": "Note",
                "style_data": {"fill_color": "transparent", "stroke_color": "#d97706"},
                "z_index": 2,
            },
            {
                "id": "ann_freehand_1",
                "annotation_type": "freehand",
                "position_x": 150.0,
                "position_y": 250.0,
                "width": 90.0,
                "height": 40.0,
                "content": json.dumps({"points": [[0, 0], [45, 20], [90, 40]]}),
                "style_data": {"stroke_color": "#2563eb", "stroke_width": 2.5},
                "z_index": 3,
            },
        ],
    }


def test_diagram_crud_lifecycle(client: TestClient) -> None:
    create_res = client.post(
        "/api/v1/diagrams",
        json={"name": "Production Env", "description": "Initial visual topology", "environment": "production"},
    )
    assert create_res.status_code == 201
    created = create_res.json()
    diagram_id = created["id"]
    assert created["name"] == "Production Env"
    assert created["nodes"] == []
    assert created["edges"] == []
    assert created["annotations"] == []

    list_res = client.get("/api/v1/diagrams")
    assert list_res.status_code == 200
    summaries = list_res.json()
    assert len(summaries) == 1
    assert summaries[0]["id"] == diagram_id
    assert summaries[0]["node_count"] == 0

    patch_res = client.patch(
        f"/api/v1/diagrams/{diagram_id}",
        json={"name": "Production Topology v1"},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["name"] == "Production Topology v1"

    del_res = client.delete(f"/api/v1/diagrams/{diagram_id}")
    assert del_res.status_code == 204

    get_after_delete = client.get(f"/api/v1/diagrams/{diagram_id}")
    assert get_after_delete.status_code == 404
    assert get_after_delete.json()["error"]["code"] == "DIAGRAM_NOT_FOUND"


def test_save_and_reopen_diagram_persists_nodes_parallel_edges_annotations_and_viewport(
    client: TestClient,
) -> None:
    diagram_id = client.post("/api/v1/diagrams", json={"name": "Main Canvas", "environment": "unspecified"}).json()["id"]
    payload = _sample_content_payload()

    save_res = client.put(f"/api/v1/diagrams/{diagram_id}/content", json=payload)
    assert save_res.status_code == 200
    saved = save_res.json()
    assert len(saved["nodes"]) == 2
    assert len(saved["edges"]) == 2
    assert len(saved["annotations"]) == 4
    assert saved["viewport"] == {"x": 45.5, "y": -20.0, "zoom": 1.25}

    original_node_created_at = {n["id"]: n["created_at"] for n in saved["nodes"]}

    # Reopen diagram and verify exact persistence
    reopened = client.get(f"/api/v1/diagrams/{diagram_id}").json()
    assert {n["id"] for n in reopened["nodes"]} == {"node_app_1", "node_db_1"}
    assert {e["id"] for e in reopened["edges"]} == {"edge_1", "edge_2"}
    assert {a["id"] for a in reopened["annotations"]} == {
        "ann_text_1",
        "ann_rect_1",
        "ann_ellipse_1",
        "ann_freehand_1",
    }

    # Update node position and save again — stable ID & original created_at preserved
    payload["nodes"][0]["position_x"] = 250.0
    payload["nodes"][0]["label"] = "App Server Renamed"
    second_save = client.put(f"/api/v1/diagrams/{diagram_id}/content", json=payload)
    assert second_save.status_code == 200
    updated_nodes = {n["id"]: n for n in second_save.json()["nodes"]}
    assert updated_nodes["node_app_1"]["position_x"] == 250.0
    assert updated_nodes["node_app_1"]["label"] == "App Server Renamed"
    assert updated_nodes["node_app_1"]["created_at"] == original_node_created_at["node_app_1"]


def test_rejects_invalid_edge_references_and_prevents_orphans(client: TestClient) -> None:
    diagram_id = client.post("/api/v1/diagrams", json={"name": "Integrity Test", "environment": "unspecified"}).json()["id"]
    payload = _sample_content_payload()
    assert client.put(f"/api/v1/diagrams/{diagram_id}/content", json=payload).status_code == 200

    # Attempt to delete node_db_1 while leaving edges referencing it -> rejected atomically
    invalid_payload = _sample_content_payload()
    invalid_payload["nodes"] = [invalid_payload["nodes"][0]]
    invalid_res = client.put(f"/api/v1/diagrams/{diagram_id}/content", json=invalid_payload)
    assert invalid_res.status_code == 422
    assert invalid_res.json()["error"]["code"] == "INVALID_EDGE_REFERENCE"

    # Previous saved state must remain completely untouched
    current = client.get(f"/api/v1/diagrams/{diagram_id}").json()
    assert len(current["nodes"]) == 2
    assert len(current["edges"]) == 2

    # Valid deletion of node + its dependent edges succeeds cleanly
    clean_payload = _sample_content_payload()
    clean_payload["nodes"] = [clean_payload["nodes"][0]]
    clean_payload["edges"] = []
    ok_res = client.put(f"/api/v1/diagrams/{diagram_id}/content", json=clean_payload)
    assert ok_res.status_code == 200
    assert len(ok_res.json()["nodes"]) == 1
    assert len(ok_res.json()["edges"]) == 0


def test_rejects_cross_diagram_references(client: TestClient) -> None:
    diagram_a = client.post("/api/v1/diagrams", json={"name": "Diagram A", "environment": "unspecified"}).json()["id"]
    diagram_b = client.post("/api/v1/diagrams", json={"name": "Diagram B", "environment": "unspecified"}).json()["id"]

    payload_a = _sample_content_payload()
    assert client.put(f"/api/v1/diagrams/{diagram_a}/content", json=payload_a).status_code == 200

    # Try reusing node_app_1 inside Diagram B -> blocked with 409 CROSS_DIAGRAM_REFERENCE
    conflict_res = client.put(f"/api/v1/diagrams/{diagram_b}/content", json=payload_a)
    assert conflict_res.status_code == 409
    assert conflict_res.json()["error"]["code"] == "CROSS_DIAGRAM_REFERENCE"

    # Diagram A still owns its nodes intact
    reloaded_a = client.get(f"/api/v1/diagrams/{diagram_a}").json()
    assert len(reloaded_a["nodes"]) == 2


def test_rejects_invalid_annotation_data_and_untrusted_styles(client: TestClient) -> None:
    diagram_id = client.post("/api/v1/diagrams", json={"name": "Security Validation", "environment": "unspecified"}).json()["id"]

    # 1. Invalid freehand content (attempting raw SVG/HTML injection instead of points JSON)
    bad_freehand = {
        "viewport": {"x": 0, "y": 0, "zoom": 1},
        "nodes": [],
        "edges": [],
        "annotations": [
            {
                "id": "ann_bad",
                "annotation_type": "freehand",
                "position_x": 0,
                "position_y": 0,
                "width": 50,
                "height": 50,
                "content": "<svg onload='alert(1)'></svg>",
                "style_data": {},
                "z_index": 0,
            }
        ],
    }
    res1 = client.put(f"/api/v1/diagrams/{diagram_id}/content", json=bad_freehand)
    assert res1.status_code == 422
    assert res1.json()["error"]["code"] == "VALIDATION_ERROR"

    # 2. Unsupported extra CSS key in node style_data
    bad_style = {
        "viewport": {"x": 0, "y": 0, "zoom": 1},
        "nodes": [
            {
                "id": "node_bad_style",
                "label": "Node",
                "visual_type": "generic_server",
                "position_x": 0,
                "position_y": 0,
                "width": 180,
                "height": 72,
                "style_data": {"background_image": "url(javascript:alert(1))"},
            }
        ],
        "edges": [],
        "annotations": [],
    }
    res2 = client.put(f"/api/v1/diagrams/{diagram_id}/content", json=bad_style)
    assert res2.status_code == 422
    assert res2.json()["error"]["code"] == "VALIDATION_ERROR"


def test_enforces_request_payload_size_limit(migrated_settings: Settings) -> None:
    tight_settings = migrated_settings.model_copy(update={"max_request_body_bytes": 1024})
    app = create_app(tight_settings)

    with TestClient(app, raise_server_exceptions=False) as local_client:
        oversized = {"name": "Big", "description": "x" * 2000}
        res = local_client.post("/api/v1/diagrams", json=oversized)
        assert res.status_code == 413
        assert res.json()["error"]["code"] == "PAYLOAD_TOO_LARGE"


def test_transaction_rollback_restores_all_entities_on_mid_save_failure(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    diagram_id = client.post("/api/v1/diagrams", json={"name": "Atomic Save Test", "environment": "unspecified"}).json()["id"]
    initial_payload = _sample_content_payload()
    assert client.put(f"/api/v1/diagrams/{diagram_id}/content", json=initial_payload).status_code == 200

    # Simulate a database commit failure AFTER deletes/upserts/flushes already executed
    def _failing_commit(self: Session) -> None:
        raise OperationalError("COMMIT", {}, Exception("simulated disk I/O failure"))

    monkeypatch.setattr(Session, "commit", _failing_commit)

    replacement_payload = {
        "viewport": {"x": 999.0, "y": 999.0, "zoom": 2.0},
        "nodes": [
            {
                "id": "node_replacement",
                "component_id": None,
                "label": "Should Roll Back",
                "visual_type": "generic_custom_node",
                "position_x": 10.0,
                "position_y": 10.0,
                "width": 180.0,
                "height": 72.0,
                "style_data": {},
            }
        ],
        "edges": [],
        "annotations": [],
    }
    failed_res = client.put(f"/api/v1/diagrams/{diagram_id}/content", json=replacement_payload)
    assert failed_res.status_code == 500
    assert failed_res.json()["error"]["code"] == "DATABASE_ERROR"
    assert "simulated disk I/O failure" not in failed_res.text

    monkeypatch.undo()

    # Reload from SQLite and verify ALL original nodes, edges, annotations, and viewport survived intact
    reloaded = client.get(f"/api/v1/diagrams/{diagram_id}").json()
    assert {n["id"] for n in reloaded["nodes"]} == {"node_app_1", "node_db_1"}
    assert {e["id"] for e in reloaded["edges"]} == {"edge_1", "edge_2"}
    assert {a["id"] for a in reloaded["annotations"]} == {
        "ann_text_1",
        "ann_rect_1",
        "ann_ellipse_1",
        "ann_freehand_1",
    }
    assert reloaded["viewport"] == {"x": 45.5, "y": -20.0, "zoom": 1.25}
