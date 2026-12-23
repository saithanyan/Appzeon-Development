from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.dependencies.auth import AuthenticatedPrincipal
from app.dependencies.permissions import require_authenticated
from app.schemas.dashboard import DashboardSummaryResponse
from app.services import dashboard_service

router = APIRouter(prefix="/dashboard", tags=["Dashboard Analytics"])


@router.get("/summary", response_model=DashboardSummaryResponse)
def get_dashboard_summary(
    principal: AuthenticatedPrincipal = Depends(require_authenticated),
    db: Session = Depends(get_db),
) -> DashboardSummaryResponse:
    """Return role-scoped analytics calculated from live database records."""
    return dashboard_service.get_dashboard_summary(db, principal)
