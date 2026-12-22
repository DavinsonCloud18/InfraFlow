from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.dependencies import get_db
from app.schemas.component import EnvironmentType
from app.schemas.network_test import (
    CancelNetworkTestResponse,
    ExecutionMethod,
    LocalNetworkTestRequest,
    NetworkTestResponse,
    NetworkTestSortBy,
    NetworkTestType,
    NetworkTestingOverviewResponse,
    PaginatedNetworkTestsResponse,
    PamNetworkTestRequest,
    SortOrder,
    TestApplicability,
    TestResultStatus,
)
from app.services.network_test_service import NetworkTestService

router = APIRouter(prefix="/network-tests", tags=["network-tests"])


@router.get(
    "/summary",
    response_model=NetworkTestingOverviewResponse,
    summary="Get aggregated network testing overview metrics and local testing defaults",
)
def get_network_testing_overview(
    db: Session = Depends(get_db),
) -> NetworkTestingOverviewResponse:
    return NetworkTestService(db).get_overview()


@router.post(
    "/local",
    response_model=NetworkTestResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Execute an on-demand Local ICMP or TCP connectivity test from the InfraFlow host",
)
def execute_local_network_test(
    payload: LocalNetworkTestRequest,
    db: Session = Depends(get_db),
) -> NetworkTestResponse:
    return NetworkTestService(db).execute_local_test(payload)


@router.post(
    "/pam",
    response_model=NetworkTestResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Manually record an externally executed PAM connectivity test result",
)
def record_pam_network_test(
    payload: PamNetworkTestRequest,
    db: Session = Depends(get_db),
) -> NetworkTestResponse:
    return NetworkTestService(db).record_pam_test(payload)


@router.post(
    "/{test_id}/cancel",
    response_model=CancelNetworkTestResponse,
    summary="Request safe cancellation of an in-flight local network test",
)
def cancel_local_network_test(
    test_id: str,
    db: Session = Depends(get_db),
) -> CancelNetworkTestResponse:
    return NetworkTestService(db).cancel_local_test(test_id)


@router.get(
    "",
    response_model=PaginatedNetworkTestsResponse,
    summary="List and filter immutable network test history",
)
def list_network_tests(
    environment: EnvironmentType | None = Query(default=None),
    component_id: str | None = Query(default=None, max_length=64),
    connection_id: str | None = Query(default=None, max_length=64),
    test_type: NetworkTestType | None = Query(default=None),
    execution_method: ExecutionMethod | None = Query(default=None),
    result: TestResultStatus | None = Query(default=None),
    applicability: TestApplicability | None = Query(default=None),
    date_from: datetime | None = Query(default=None),
    date_to: datetime | None = Query(default=None),
    search: str | None = Query(default=None, max_length=200),
    sort_by: NetworkTestSortBy = Query(default="tested_at"),
    sort_order: SortOrder = Query(default="desc"),
    page: int = Query(default=1, ge=1, le=10000),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
) -> PaginatedNetworkTestsResponse:
    return NetworkTestService(db).list_tests(
        environment=environment,
        component_id=component_id,
        connection_id=connection_id,
        test_type=test_type,
        execution_method=execution_method,
        result=result,
        applicability=applicability,
        date_from=date_from,
        date_to=date_to,
        search=search,
        sort_by=sort_by,
        sort_order=sort_order,
        page=page,
        page_size=page_size,
    )


@router.get(
    "/{test_id}",
    response_model=NetworkTestResponse,
    summary="Get full details of an immutable network test record",
)
def get_network_test(
    test_id: str,
    db: Session = Depends(get_db),
) -> NetworkTestResponse:
    return NetworkTestService(db).get_test(test_id)
