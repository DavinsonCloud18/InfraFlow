from __future__ import annotations

from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import inspect, select, text
from sqlalchemy.exc import IntegrityError

from app.core.config import Settings
from app.database.session import build_engine, build_session_factory
from app.models.metadata import AppMetadata

BACKEND_DIR = Path(__file__).resolve().parents[1]


def test_default_settings_enforce_local_security_baseline() -> None:
    settings = Settings(_env_file=None)
    assert settings.app_name == "InfraFlow API"
    assert settings.host == "127.0.0.1"
    assert "*" not in settings.cors_origins
    assert "http://127.0.0.1:5173" in settings.cors_origins
    assert 0 < settings.network_test_default_timeout_seconds <= settings.network_test_max_timeout_seconds
    assert settings.network_test_max_concurrency >= 1


def test_health_endpoint_reports_application_and_sqlite_pragmas(client: TestClient) -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200

    body = response.json()
    assert body["status"] == "ok"
    assert body["application"] == "InfraFlow API"
    assert body["version"] == "0.1.0"
    assert body["database"]["status"] == "ok"
    assert body["database"]["dialect"] == "sqlite"
    assert body["database"]["foreign_keys_enabled"] is True
    assert body["database"]["journal_mode"].lower() == "wal"


def test_cors_allows_local_frontend_and_blocks_external_origin(client: TestClient) -> None:
    allowed = client.get(
        "/api/v1/health",
        headers={"Origin": "http://127.0.0.1:5173"},
    )
    assert allowed.status_code == 200
    assert allowed.headers.get("access-control-allow-origin") == "http://127.0.0.1:5173"

    blocked = client.get(
        "/api/v1/health",
        headers={"Origin": "https://untrusted.example.com"},
    )
    assert blocked.status_code == 200
    assert "access-control-allow-origin" not in blocked.headers


def test_not_found_returns_consistent_error_envelope(client: TestClient) -> None:
    response = client.get("/api/v1/non-existent-resource")
    assert response.status_code == 404

    body = response.json()
    assert body["error"]["code"] == "NOT_FOUND"
    assert isinstance(body["error"]["message"], str)
    assert isinstance(body["error"]["details"], list)


def test_validation_and_unhandled_errors_do_not_leak_internal_details(test_app: FastAPI) -> None:
    @test_app.get("/api/v1/_test/validate/{item_id}")
    def _validate_item(item_id: int) -> dict[str, int]:
        return {"item_id": item_id}

    @test_app.get("/api/v1/_test/crash")
    def _crash() -> None:
        raise RuntimeError("sensitive internal path C:/secret/internal")

    with TestClient(test_app, raise_server_exceptions=False) as test_client:
        validation_res = test_client.get("/api/v1/_test/validate/not-an-int")
        assert validation_res.status_code == 422
        validation_body = validation_res.json()
        assert validation_body["error"]["code"] == "VALIDATION_ERROR"
        assert len(validation_body["error"]["details"]) >= 1

        crash_res = test_client.get("/api/v1/_test/crash")
        assert crash_res.status_code == 500
        crash_body = crash_res.json()
        assert crash_body["error"]["code"] == "INTERNAL_ERROR"
        assert "C:/secret/internal" not in crash_res.text
        assert "RuntimeError" not in crash_res.text


def test_sqlite_foreign_key_constraint_is_enforced(test_settings: Settings) -> None:
    engine = build_engine(test_settings)
    try:
        with engine.begin() as conn:
            conn.execute(text("CREATE TABLE parent_test (id INTEGER PRIMARY KEY)"))
            conn.execute(
                text(
                    "CREATE TABLE child_test ("
                    "id INTEGER PRIMARY KEY, "
                    "parent_id INTEGER NOT NULL REFERENCES parent_test(id)"
                    ")"
                )
            )

        with pytest.raises(IntegrityError):
            with engine.begin() as conn:
                conn.execute(text("INSERT INTO child_test (id, parent_id) VALUES (1, 999)"))
    finally:
        engine.dispose()


def test_alembic_initial_migration_on_fresh_and_existing_database(tmp_path: Path) -> None:
    db_file = tmp_path / "migrated_infraflow.db"
    db_url = f"sqlite:///{db_file.as_posix()}"

    alembic_cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)

    # 1. Fresh database upgrade
    command.upgrade(alembic_cfg, "head")
    assert db_file.exists()

    settings = Settings(environment="testing", database_url=db_url, _env_file=None)
    engine = build_engine(settings)
    session_factory = build_session_factory(engine)
    try:
        tables = set(inspect(engine).get_table_names())
        assert "app_metadata" in tables
        assert "alembic_version" in tables

        # Verify SQLAlchemy session persistence and rollback behavior
        with session_factory() as session:
            session.add(AppMetadata(key="schema_phase", value="phase_0"))
            session.commit()

        with session_factory() as session:
            session.add(AppMetadata(key="rolled_back_key", value="should_not_persist"))
            session.rollback()

        # 2. Re-running migrations on an already initialized database preserves data
        command.upgrade(alembic_cfg, "head")

        with session_factory() as session:
            saved = session.execute(
                select(AppMetadata).where(AppMetadata.key == "schema_phase")
            ).scalar_one()
            assert saved.value == "phase_0"

            rolled_back = session.execute(
                select(AppMetadata).where(AppMetadata.key == "rolled_back_key")
            ).scalar_one_or_none()
            assert rolled_back is None
    finally:
        engine.dispose()
