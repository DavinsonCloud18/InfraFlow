from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.dependencies import get_db
from app.schemas.dashboard import DashboardOverviewResponse, GlobalSearchResponse
from app.services.dashboard_service import DashboardService

router = APIRouter(tags=["dashboard"])


@router.get(
    "/dashboard/overview",
    response_model=DashboardOverviewResponse,
    summary="Get authoritative operational dashboard counts, distributions, testing summaries, recent activity, and attention items",
)
def get_dashboard_overview(
    db: Session = Depends(get_db),
) -> DashboardOverviewResponse:
    return DashboardService(db).get_overview()


@router.get(
    "/search",
    response_model=GlobalSearchResponse,
    summary="Unified read-only global search across diagrams, components, IPs, hostnames, zones, and connections",
)
def global_search(
    q: str = Query(default="", max_length=200),
    include_archived: bool = Query(default=False),
    limit: int = Query(default=20, ge=1, le=50),
    db: Session = Depends(get_db),
) -> GlobalSearchResponse:
    return DashboardService(db).global_search(
        query=q,
        include_archived=include_archived,
        limit=limit,
    )
