"""Role-scoped dashboard analytics computed from live PostgreSQL records."""

from datetime import date
import math

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.dependencies.auth import AuthenticatedPrincipal
from app.models import ActivityLog, Project, ProjectMember, Task, User
from app.schemas.dashboard import (
    DashboardSummaryResponse,
    PaginatedActivityLogsResponse,
    PriorityBreakdown,
    StatusBreakdown,
)
from app.schemas.task import ActivityLogResponse


def _build_activity_query(principal: AuthenticatedPrincipal):
    """Build role-scoped ActivityLog + actor User query ordered newest-first."""
    is_admin = "ADMIN" in principal.roles
    is_pm = "PROJECT_MANAGER" in principal.roles

    act_query = (
        select(ActivityLog, User)
        .join(User, ActivityLog.user_id == User.id)
        .order_by(ActivityLog.created_at.desc())
    )
    if not is_admin:
        if is_pm:
            managed_ids = select(Project.id).where(
                Project.project_manager_id == principal.user.id
            )
            act_query = act_query.where(ActivityLog.project_id.in_(managed_ids))
        else:
            act_query = act_query.where(ActivityLog.user_id == principal.user.id)
    return act_query


def _serialize_activity_rows(act_rows) -> list[ActivityLogResponse]:
    """Serialize (ActivityLog, User) tuples to ActivityLogResponse items."""
    return [
        ActivityLogResponse(
            id=log.id,
            user_id=log.user_id,
            actor_name=actor.full_name,
            actor_email=actor.email,
            project_id=log.project_id,
            task_id=log.task_id,
            action=log.action,
            description=log.description,
            created_at=log.created_at,
        )
        for log, actor in act_rows
    ]


def get_dashboard_summary(
    db: Session,
    principal: AuthenticatedPrincipal,
) -> DashboardSummaryResponse:
    """Compute role-scoped project, task, overdue, and activity analytics."""
    is_admin = "ADMIN" in principal.roles
    is_pm = "PROJECT_MANAGER" in principal.roles

    project_query = select(Project.id)
    task_query = select(Task)

    if not is_admin:
        member_project_ids = select(ProjectMember.project_id).where(
            ProjectMember.user_id == principal.user.id
        )
        if is_pm:
            managed_project_ids = select(Project.id).where(
                Project.project_manager_id == principal.user.id
            )
            project_query = project_query.where(
                or_(
                    Project.project_manager_id == principal.user.id,
                    Project.id.in_(member_project_ids),
                )
            )
            task_query = task_query.where(Task.project_id.in_(managed_project_ids))
        else:
            project_query = project_query.where(Project.id.in_(member_project_ids))
            task_query = task_query.where(
                Task.assigned_to == principal.user.id,
                Task.project_id.in_(member_project_ids),
            )

    total_projects = (
        db.scalar(select(func.count()).select_from(project_query.subquery())) or 0
    )

    tasks = db.scalars(task_query).all()
    total_tasks = len(tasks)
    today = date.today()

    status_counts = {
        "TODO": 0,
        "IN_PROGRESS": 0,
        "IN_REVIEW": 0,
        "DONE": 0,
        "BLOCKED": 0,
    }
    priority_counts = {
        "LOW": 0,
        "MEDIUM": 0,
        "HIGH": 0,
        "CRITICAL": 0,
    }
    overdue_tasks = 0

    for t in tasks:
        if t.status in status_counts:
            status_counts[t.status] += 1
        if t.priority in priority_counts:
            priority_counts[t.priority] += 1
        if t.due_date is not None and t.due_date < today and t.status != "DONE":
            overdue_tasks += 1

    pending_tasks = status_counts["TODO"] + status_counts["BLOCKED"]
    in_progress_tasks = status_counts["IN_PROGRESS"] + status_counts["IN_REVIEW"]
    completed_tasks = status_counts["DONE"]
    average_task_progress = (
        round(sum(t.progress_percentage for t in tasks) / total_tasks, 1)
        if total_tasks > 0
        else 0.0
    )
    completion_percentage = (
        round((completed_tasks / total_tasks) * 100.0, 1) if total_tasks > 0 else 0.0
    )

    # Recent activities scoped by role
    act_rows = db.execute(_build_activity_query(principal).limit(12)).all()
    recent_activities = _serialize_activity_rows(act_rows)

    total_users = None
    active_users = None
    if is_admin:
        total_users = db.scalar(select(func.count(User.id))) or 0
        active_users = (
            db.scalar(select(func.count(User.id)).where(User.is_active.is_(True)))
            or 0
        )

    return DashboardSummaryResponse(
        total_projects=total_projects,
        total_tasks=total_tasks,
        pending_tasks=pending_tasks,
        in_progress_tasks=in_progress_tasks,
        completed_tasks=completed_tasks,
        overdue_tasks=overdue_tasks,
        average_task_progress=average_task_progress,
        completion_percentage=completion_percentage,
        status_breakdown=StatusBreakdown(
            todo=status_counts["TODO"],
            in_progress=status_counts["IN_PROGRESS"],
            in_review=status_counts["IN_REVIEW"],
            done=status_counts["DONE"],
            blocked=status_counts["BLOCKED"],
        ),
        priority_breakdown=PriorityBreakdown(
            low=priority_counts["LOW"],
            medium=priority_counts["MEDIUM"],
            high=priority_counts["HIGH"],
            critical=priority_counts["CRITICAL"],
        ),
        recent_activities=recent_activities,
        total_users=total_users,
        active_users=active_users,
    )


def list_recent_activities(
    db: Session,
    principal: AuthenticatedPrincipal,
    page: int = 1,
    page_size: int = 10,
) -> PaginatedActivityLogsResponse:
    """Return paginated role-scoped activity logs ordered newest-first."""
    base_query = _build_activity_query(principal)
    total = db.scalar(select(func.count()).select_from(base_query.subquery())) or 0
    total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1
    offset = (page - 1) * page_size
    rows = db.execute(base_query.offset(offset).limit(page_size)).all()

    return PaginatedActivityLogsResponse(
        items=_serialize_activity_rows(rows),
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )
