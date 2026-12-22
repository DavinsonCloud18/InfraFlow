from __future__ import annotations

import logging
from pathlib import Path


def configure_logging(log_level: str = "INFO", logs_dir: Path | None = None) -> None:
    """Configure application logging without exposing sensitive runtime secrets."""
    level = getattr(logging, log_level.upper(), logging.INFO)
    handlers: list[logging.Handler] = [logging.StreamHandler()]

    if logs_dir is not None:
        logs_dir.mkdir(parents=True, exist_ok=True)
        handlers.append(logging.FileHandler(logs_dir / "infraflow.log", encoding="utf-8"))

    logging.basicConfig(
        level=level,
        format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
        handlers=handlers,
        force=True,
    )
