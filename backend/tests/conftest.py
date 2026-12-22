from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app

BACKEND_DIR = Path(__file__).resolve().parents[1]


@pytest.fixture()
def test_settings(tmp_path: Path) -> Settings:
    db_file = tmp_path / "test_infraflow.db"
    return Settings(
        environment="testing",
        database_url=f"sqlite:///{db_file.as_posix()}",
        data_dir=tmp_path / "data",
        logs_dir=tmp_path / "logs",
        exports_dir=tmp_path / "exports",
        sqlite_wal_mode=True,
    )


@pytest.fixture()
def migrated_settings(test_settings: Settings) -> Settings:
    alembic_cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    alembic_cfg.set_main_option("sqlalchemy.url", test_settings.resolved_database_url)
    command.upgrade(alembic_cfg, "head")
    return test_settings


@pytest.fixture()
def test_app(migrated_settings: Settings) -> FastAPI:
    return create_app(migrated_settings)


@pytest.fixture()
def client(test_app: FastAPI) -> Iterator[TestClient]:
    with TestClient(test_app, raise_server_exceptions=False) as test_client:
        yield test_client
