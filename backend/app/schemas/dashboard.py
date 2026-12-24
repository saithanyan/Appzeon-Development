from typing import List, Optional

from pydantic import BaseModel

from app.schemas.task import ActivityLogResponse


class StatusBreakdown(BaseModel):
    """Task counts grouped by status."""

    todo: int = 0
    in_progress: int = 0
    in_review: int = 0
    done: int = 0
    blocked: int = 0


class PriorityBreakdown(BaseModel):
    """Task counts grouped by priority."""

    low: int = 0
    medium: int = 0
    high: int = 0
    critical: int = 0


class DashboardSummaryResponse(BaseModel):
    """Role-scoped analytics summary calculated from live database records."""

    total_projects: int
    total_tasks: int
    pending_tasks: int
    in_progress_tasks: int
    completed_tasks: int
    overdue_tasks: int
    average_task_progress: float
    completion_percentage: float
    status_breakdown: StatusBreakdown
    priority_breakdown: PriorityBreakdown
    recent_activities: List[ActivityLogResponse]
    total_users: Optional[int] = None
    active_users: Optional[int] = None


class PaginatedActivityLogsResponse(BaseModel):
    """Paginated activity log listing response."""

    items: List[ActivityLogResponse]
    total: int
    page: int
    page_size: int
    total_pages: int
