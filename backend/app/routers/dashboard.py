from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.dependencies.auth import AuthenticatedPrincipal
from app.dependencies.permissions import require_authenticated
from app.schemas.dashboard import (
    DashboardSummaryResponse,
    PaginatedActivityLogsResponse,
)
from app.services import dashboard_service

router = APIRouter(prefix="/dashboard", tags=["Dashboard Analytics"])


@router.get("/summary", response_model=DashboardSummaryResponse)
def get_dashboard_summary(
    principal: AuthenticatedPrincipal = Depends(require_authenticated),
    db: Session = Depends(get_db),
) -> DashboardSummaryResponse:
    """Return role-scoped analytics calculated from live database records."""
    return dashboard_service.get_dashboard_summary(db, principal)


@router.get("/activities", response_model=PaginatedActivityLogsResponse)
def list_recent_activities(
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=50),
    principal: AuthenticatedPrincipal = Depends(require_authenticated),
    db: Session = Depends(get_db),
) -> PaginatedActivityLogsResponse:
    """Return paginated role-scoped recent activity logs."""
    return dashboard_service.list_recent_activities(
        db, principal, page=page, page_size=page_size
    )
