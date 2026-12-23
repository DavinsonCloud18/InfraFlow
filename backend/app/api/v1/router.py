from __future__ import annotations

from fastapi import APIRouter

from app.api.v1.components import router as components_router
from app.api.v1.connections import router as connections_router
from app.api.v1.dashboard import router as dashboard_router
from app.api.v1.diagrams import router as diagrams_router
from app.api.v1.discovery import router as discovery_router
from app.api.v1.health import router as health_router
from app.api.v1.hosting import router as hosting_router
from app.api.v1.network_tests import router as network_tests_router
from app.api.v1.zones import router as zones_router

api_v1_router = APIRouter(prefix="/api/v1")
api_v1_router.include_router(health_router)
api_v1_router.include_router(dashboard_router)
api_v1_router.include_router(diagrams_router)
api_v1_router.include_router(components_router)
api_v1_router.include_router(zones_router)
api_v1_router.include_router(connections_router)
api_v1_router.include_router(network_tests_router)
api_v1_router.include_router(discovery_router)
api_v1_router.include_router(hosting_router)
