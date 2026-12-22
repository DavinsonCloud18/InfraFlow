from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parents[2]
PROJECT_ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    """Application settings loaded from environment variables and optional .env files."""

    model_config = SettingsConfigDict(
        env_prefix="INFRAFLOW_",
        env_file=(str(PROJECT_ROOT / ".env"), str(BACKEND_ROOT / ".env")),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "InfraFlow API"
    app_version: str = "0.1.0"
    environment: Literal["development", "testing", "production"] = "development"
    debug: bool = False

    # Local-only binding by default (Security Standard 3.1 / Phase 0 Section 9.1)
    host: str = "127.0.0.1"
    port: int = Field(default=8000, ge=1, le=65535)

    # Restricted to local frontend origins only
    cors_origins: list[str] = Field(
        default_factory=lambda: [
            "http://127.0.0.1:5173",
            "http://localhost:5173",
        ]
    )

    # Configurable local storage paths (Tech Stack Section 9.3 / Phase 0 Section 7.3)
    data_dir: Path = Field(default_factory=lambda: PROJECT_ROOT / "data")
    logs_dir: Path = Field(default_factory=lambda: PROJECT_ROOT / "logs")
    exports_dir: Path = Field(default_factory=lambda: PROJECT_ROOT / "exports")
    database_url: str | None = None

    # SQLite configuration (Tech Stack Section 5.4 / Phase 0 Section 7.1)
    sqlite_wal_mode: bool = True
    sqlite_busy_timeout_ms: int = Field(default=5000, ge=500, le=60000)

    # Bounded network-testing defaults (Security Standard 3.2 / Phase 4 Section 4.1 & 11.2)
    network_test_default_timeout_seconds: float = Field(default=3.0, gt=0.1, le=30.0)
    network_test_max_timeout_seconds: float = Field(default=15.0, gt=0.5, le=30.0)
    network_test_icmp_attempts: int = Field(default=4, ge=1, le=10)
    network_test_icmp_timeout_seconds: float = Field(default=1.0, gt=0.1, le=10.0)
    network_test_tcp_timeout_seconds: float = Field(default=3.0, gt=0.1, le=15.0)
    network_test_max_duration_seconds: float = Field(default=15.0, gt=1.0, le=30.0)
    network_test_max_concurrency: int = Field(default=5, ge=1, le=20)
    network_test_local_origin: str = "InfraFlow Host"
    network_test_allow_public_ips: bool = True

    # Conservative, bounded Infrastructure Discovery limits (Phase 5 Section 4.2 & 6.3)
    discovery_max_targets_per_session: int = Field(default=64, ge=1, le=256)
    discovery_max_ports_per_target: int = Field(default=15, ge=1, le=50)
    discovery_max_concurrency: int = Field(default=5, ge=1, le=16)
    discovery_per_operation_timeout_seconds: float = Field(default=1.5, gt=0.1, le=10.0)
    discovery_max_session_duration_seconds: float = Field(default=120.0, gt=5.0, le=600.0)
    discovery_max_active_sessions: int = Field(default=2, ge=1, le=5)
    discovery_allow_public_ips: bool = False

    # Request payload safety bound (Phase 1 Section 15)
    max_request_body_bytes: int = Field(default=5 * 1024 * 1024, ge=1024, le=25 * 1024 * 1024)

    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = "INFO"

    @field_validator("cors_origins", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: object) -> object:
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value

    @property
    def resolved_database_url(self) -> str:
        if self.database_url:
            return self.database_url
        db_path = (self.data_dir / "infraflow.db").resolve()
        return f"sqlite:///{db_path.as_posix()}"

    def ensure_runtime_directories(self) -> None:
        """Create local runtime directories when running against filesystem storage."""
        for directory in (
            self.data_dir,
            self.data_dir / "backups",
            self.logs_dir,
            self.exports_dir,
        ):
            directory.mkdir(parents=True, exist_ok=True)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
