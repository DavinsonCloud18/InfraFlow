from __future__ import annotations

import logging
import time
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1.router import api_v1_router
from app.core.config import Settings, get_settings
from app.core.exceptions import register_exception_handlers
from app.core.logging import configure_logging
from app.database.session import build_engine, build_session_factory, check_database_connection
from app.schemas.common import ErrorDetail, ErrorEnvelope

lifecycle_logger = logging.getLogger("infraflow.lifecycle")
request_logger = logging.getLogger("infraflow.api")
database_logger = logging.getLogger("infraflow.database")


def create_app(settings: Settings | None = None) -> FastAPI:
    """Create and configure the InfraFlow FastAPI application."""
    app_settings = settings or get_settings()

    @asynccontextmanager
    async def lifespan(application: FastAPI) -> AsyncIterator[None]:
        if app_settings.environment != "testing":
            app_settings.ensure_runtime_directories()
            configure_logging(app_settings.log_level, app_settings.logs_dir)
        else:
            configure_logging(app_settings.log_level, None)

        lifecycle_logger.info(
            "Starting %s v%s (environment=%s, bind=%s:%s)",
            app_settings.app_name,
            app_settings.app_version,
            app_settings.environment,
            app_settings.host,
            app_settings.port,
        )

        engine = build_engine(app_settings)
        session_factory = build_session_factory(engine)
        application.state.engine = engine
        application.state.session_factory = session_factory

        try:
            with session_factory() as session:
                db_status = check_database_connection(session)
            database_logger.info(
                "Database initialized (dialect=%s, foreign_keys=%s, journal_mode=%s)",
                db_status.get("dialect"),
                db_status.get("foreign_keys_enabled"),
                db_status.get("journal_mode"),
            )
        except Exception:
            database_logger.exception("Database initialization check failed")
            engine.dispose()
            raise

        try:
            yield
        finally:
            lifecycle_logger.info("Shutting down %s", app_settings.app_name)
            engine.dispose()

    app = FastAPI(
        title=app_settings.app_name,
        version=app_settings.app_version,
        docs_url="/api/docs" if app_settings.environment != "production" else None,
        redoc_url=None,
        openapi_url="/api/openapi.json" if app_settings.environment != "production" else None,
        lifespan=lifespan,
    )
    app.state.settings = app_settings

    # Restrict cross-origin access to intended local frontend origins only (Security Standard 3.1)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=app_settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Accept"],
    )

    @app.middleware("http")
    async def enforce_request_size_and_log(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        start = time.perf_counter()
        content_length = request.headers.get("content-length")
        if content_length is not None:
            try:
                parsed_length = int(content_length)
            except ValueError:
                parsed_length = 0
            if parsed_length > app_settings.max_request_body_bytes:
                payload = ErrorEnvelope(
                    error=ErrorDetail(
                        code="PAYLOAD_TOO_LARGE",
                        message="Request body exceeds the maximum allowed size.",
                    )
                )
                return JSONResponse(
                    status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                    content=payload.model_dump(),
                )

        response = await call_next(request)
        elapsed_ms = (time.perf_counter() - start) * 1000.0
        request_logger.info(
            "%s %s -> %d (%.1fms)",
            request.method,
            request.url.path,
            response.status_code,
            elapsed_ms,
        )
        return response

    register_exception_handlers(app)
    app.include_router(api_v1_router)

    return app


app = create_app()
