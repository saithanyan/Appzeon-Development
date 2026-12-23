"""Task, comment, and activity history management service."""

import math
import uuid
from datetime import date, datetime, timezone
from typing import List, Optional

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.dependencies.auth import AuthenticatedPrincipal
from app.dependencies.permissions import authorize_project_access
from app.models import (
    ActivityLog,
    Comment,
    Project,
    ProjectMember,
    Task,
    User,
    VALID_TASK_PRIORITIES,
    VALID_TASK_STATUSES,
)
from app.schemas.project import UserSummary
from app.schemas.task import (
    ActivityLogResponse,
    CommentCreateRequest,
    CommentResponse,
    PaginatedTasksResponse,
    TaskCreateRequest,
    TaskDetailResponse,
    TaskResponse,
    TaskReviewRequest,
    TaskStatusUpdateRequest,
    TaskUpdateRequest,
)
from app.services.domain_service import (
    DomainValidationError,
    add_comment as domain_add_comment,
    create_task as domain_create_task,
    record_activity,
)

ALLOWED_STATUS_TRANSITIONS: dict[str, set[str]] = {
    "TODO": {"IN_PROGRESS", "BLOCKED"},
    "IN_PROGRESS": {"IN_REVIEW", "BLOCKED"},
    "IN_REVIEW": {"DONE", "IN_PROGRESS"},
    "BLOCKED": {"IN_PROGRESS", "TODO"},
    "DONE": set(),
}


class TaskServiceError(Exception):
    """Domain/service error mapped to an HTTP status code."""

    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.status_code = status_code


def _is_assigned_developer(task: Task, principal: AuthenticatedPrincipal) -> bool:
    return (
        "DEVELOPER" in principal.roles
        and task.assigned_to == principal.user.id
    )


def _to_task_response(db: Session, task: Task) -> TaskResponse:
    project = db.get(Project, task.project_id)
    assignee_summary = None
    if task.assigned_to is not None:
        assignee = db.get(User, task.assigned_to)
        if assignee is not None:
            assignee_summary = UserSummary.model_validate(assignee)

    is_overdue = bool(
        task.due_date is not None
        and task.due_date < date.today()
        and task.status != "DONE"
    )

    return TaskResponse(
        id=task.id,
        project_id=task.project_id,
        project_name=project.name if project else "",
        title=task.title,
        description=task.description,
        assigned_to=task.assigned_to,
        assignee=assignee_summary,
        created_by=task.created_by,
        priority=task.priority,
        status=task.status,
        progress_percentage=task.progress_percentage,
        start_date=task.start_date,
        due_date=task.due_date,
        completed_at=task.completed_at,
        is_overdue=is_overdue,
        created_at=task.created_at,
        updated_at=task.updated_at,
    )


def list_task_comments(db: Session, task_id: uuid.UUID) -> List[CommentResponse]:
    """Return comments for a task ordered chronologically."""
    rows = db.execute(
        select(Comment, User)
        .join(User, Comment.user_id == User.id)
        .where(Comment.task_id == task_id)
        .order_by(Comment.created_at.asc())
    ).all()
    return [
        CommentResponse(
            id=comment.id,
            task_id=comment.task_id,
            user_id=comment.user_id,
            author_name=user.full_name,
            author_email=user.email,
            content=comment.content,
            created_at=comment.created_at,
            updated_at=comment.updated_at,
        )
        for comment, user in rows
    ]


def list_task_activities(db: Session, task_id: uuid.UUID) -> List[ActivityLogResponse]:
    """Return activity history entries for a task."""
    rows = db.execute(
        select(ActivityLog, User)
        .join(User, ActivityLog.user_id == User.id)
        .where(ActivityLog.task_id == task_id)
        .order_by(ActivityLog.created_at.desc())
    ).all()
    return [
        ActivityLogResponse(
            id=log.id,
            user_id=log.user_id,
            actor_name=user.full_name,
            actor_email=user.email,
            project_id=log.project_id,
            task_id=log.task_id,
            action=log.action,
            description=log.description,
            created_at=log.created_at,
        )
        for log, user in rows
    ]


def get_task_detail(db: Session, task: Task) -> TaskDetailResponse:
    """Return full task details including comments and activity history."""
    base = _to_task_response(db, task)
    return TaskDetailResponse(
        **base.model_dump(),
        comments=list_task_comments(db, task.id),
        activities=list_task_activities(db, task.id),
    )


def list_tasks_for_principal(
    db: Session,
    principal: AuthenticatedPrincipal,
    *,
    search: Optional[str] = None,
    project_id: Optional[uuid.UUID] = None,
    status: Optional[str] = None,
    priority: Optional[str] = None,
    sort_by: str = "created_at_desc",
    page: int = 1,
    page_size: int = 10,
) -> PaginatedTasksResponse:
    """List tasks scoped to the authenticated user's role, membership, and assignment."""
    if status is not None and status not in VALID_TASK_STATUSES:
        raise TaskServiceError(f"Invalid task status: {status}", status_code=400)
    if priority is not None and priority not in VALID_TASK_PRIORITIES:
        raise TaskServiceError(f"Invalid task priority: {priority}", status_code=400)

    query = select(Task)

    if "ADMIN" not in principal.roles:
        member_project_ids = select(ProjectMember.project_id).where(
            ProjectMember.user_id == principal.user.id
        )
        if "PROJECT_MANAGER" in principal.roles:
            managed_project_ids = select(Project.id).where(
                Project.project_manager_id == principal.user.id
            )
            query = query.where(Task.project_id.in_(managed_project_ids))
        else:
            query = query.where(
                Task.assigned_to == principal.user.id,
                Task.project_id.in_(member_project_ids),
            )

    if project_id is not None:
        query = query.where(Task.project_id == project_id)
    if search:
        pattern = f"%{search.strip()}%"
        query = query.where(
            or_(
                Task.title.ilike(pattern),
                Task.description.ilike(pattern),
            )
        )
    if status is not None:
        query = query.where(Task.status == status)
    if priority is not None:
        query = query.where(Task.priority == priority)

    if sort_by == "due_date_asc":
        query = query.order_by(Task.due_date.asc().nulls_last(), Task.created_at.desc())
    elif sort_by == "due_date_desc":
        query = query.order_by(Task.due_date.desc().nulls_last(), Task.created_at.desc())
    else:
        query = query.order_by(Task.created_at.desc())

    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1
    offset = (page - 1) * page_size

    rows = db.scalars(query.offset(offset).limit(page_size)).all()
    items = [_to_task_response(db, row) for row in rows]

    return PaginatedTasksResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


def create_task_for_principal(
    db: Session,
    payload: TaskCreateRequest,
    *,
    principal: AuthenticatedPrincipal,
) -> TaskDetailResponse:
    """Create a task in a managed project starting at TODO (0% progress)."""
    authorize_project_access(payload.project_id, principal, db, require_manage=True)

    if (
        payload.start_date
        and payload.due_date
        and payload.due_date < payload.start_date
    ):
        raise TaskServiceError(
            "Task due_date cannot be earlier than start_date.",
            status_code=400,
        )

    if payload.status != "TODO":
        raise TaskServiceError(
            "New tasks must start in TODO status.",
            status_code=400,
        )
    if payload.progress_percentage != 0:
        raise TaskServiceError(
            "New tasks must start at 0% progress.",
            status_code=400,
        )

    try:
        task = domain_create_task(
            db,
            project_id=payload.project_id,
            title=payload.title.strip(),
            description=payload.description,
            created_by=principal.user.id,
            assigned_to=payload.assigned_to,
            priority=payload.priority,
            status="TODO",
            progress_percentage=0,
            start_date=payload.start_date,
            due_date=payload.due_date,
        )
    except DomainValidationError as exc:
        raise TaskServiceError(str(exc), status_code=400) from exc

    record_activity(
        db,
        user_id=principal.user.id,
        project_id=task.project_id,
        task_id=task.id,
        action="TASK_CREATED",
        description=f"Created task '{task.title}'.",
    )
    if task.assigned_to is not None:
        assignee = db.get(User, task.assigned_to)
        record_activity(
            db,
            user_id=principal.user.id,
            project_id=task.project_id,
            task_id=task.id,
            action="TASK_ASSIGNED",
            description=f"Assigned task '{task.title}' to {assignee.email if assignee else task.assigned_to}.",
        )

    db.commit()
    db.refresh(task)
    return get_task_detail(db, task)


def update_task_for_principal(
    db: Session,
    task: Task,
    payload: TaskUpdateRequest,
    *,
    principal: AuthenticatedPrincipal,
) -> TaskDetailResponse:
    """Update task metadata and assignment (ADMIN or assigned PM; cannot modify progress)."""
    if (
        "progress_percentage" in payload.model_fields_set
        and payload.progress_percentage is not None
        and not _is_assigned_developer(task, principal)
    ):
        raise TaskServiceError(
            "Project Managers and Admins cannot directly modify developer task progress.",
            status_code=403,
        )

    new_start = payload.start_date if payload.start_date is not None else task.start_date
    new_due = payload.due_date if payload.due_date is not None else task.due_date
    if new_start and new_due and new_due < new_start:
        raise TaskServiceError(
            "Task due_date cannot be earlier than start_date.",
            status_code=400,
        )

    old_status = task.status
    old_assignee = task.assigned_to

    if "assigned_to" in payload.model_fields_set:
        if payload.assigned_to is not None:
            is_member = db.scalar(
                select(ProjectMember.id).where(
                    ProjectMember.project_id == task.project_id,
                    ProjectMember.user_id == payload.assigned_to,
                )
            )
            if is_member is None:
                raise TaskServiceError(
                    "User must be a member of the project before being assigned a task.",
                    status_code=400,
                )
        task.assigned_to = payload.assigned_to

    if payload.title is not None:
        task.title = payload.title.strip()
    if payload.description is not None:
        task.description = payload.description
    if payload.priority is not None:
        task.priority = payload.priority
    if payload.start_date is not None:
        task.start_date = payload.start_date
    if payload.due_date is not None:
        task.due_date = payload.due_date

    if payload.status is not None and payload.status != old_status:
        if payload.status not in ALLOWED_STATUS_TRANSITIONS.get(old_status, set()):
            raise TaskServiceError(
                f"Invalid status transition from {old_status} to {payload.status}.",
                status_code=400,
            )
        task.status = payload.status
        if payload.status == "DONE":
            task.completed_at = datetime.now(timezone.utc)
        else:
            task.completed_at = None

    if "assigned_to" in payload.model_fields_set and task.assigned_to != old_assignee:
        assignee = db.get(User, task.assigned_to) if task.assigned_to else None
        record_activity(
            db,
            user_id=principal.user.id,
            project_id=task.project_id,
            task_id=task.id,
            action="TASK_ASSIGNED",
            description=(
                f"Assigned task '{task.title}' to {assignee.email}."
                if assignee
                else f"Unassigned task '{task.title}'."
            ),
        )

    if payload.status is not None and task.status != old_status:
        record_activity(
            db,
            user_id=principal.user.id,
            project_id=task.project_id,
            task_id=task.id,
            action="TASK_STATUS_CHANGED",
            description=f"Changed status of '{task.title}' from {old_status} to {task.status}.",
        )
    else:
        record_activity(
            db,
            user_id=principal.user.id,
            project_id=task.project_id,
            task_id=task.id,
            action="TASK_UPDATED",
            description=f"Updated task '{task.title}'.",
        )

    db.commit()
    db.refresh(task)
    return get_task_detail(db, task)


def update_task_status_for_principal(
    db: Session,
    task: Task,
    payload: TaskStatusUpdateRequest,
    *,
    principal: AuthenticatedPrincipal,
) -> TaskDetailResponse:
    """Enforce role-based progress authorization and task lifecycle transitions."""
    is_dev_assignee = _is_assigned_developer(task, principal)

    if payload.progress_percentage is not None and not is_dev_assignee:
        raise TaskServiceError(
            "Only the assigned developer can update task progress.",
            status_code=403,
        )

    old_status = task.status
    old_progress = task.progress_percentage
    target_status = payload.status if payload.status is not None else old_status

    if target_status != old_status:
        if target_status not in ALLOWED_STATUS_TRANSITIONS.get(old_status, set()):
            raise TaskServiceError(
                f"Invalid status transition from {old_status} to {target_status}.",
                status_code=400,
            )

        if target_status == "DONE" and "PROJECT_MANAGER" not in principal.roles and "ADMIN" not in principal.roles:
            raise TaskServiceError(
                "Developers must submit tasks for review; only a Project Manager can approve to DONE.",
                status_code=403,
            )

        if target_status == "IN_REVIEW":
            if not is_dev_assignee:
                raise TaskServiceError(
                    "Only the assigned developer can submit a task for review.",
                    status_code=403,
                )
            effective_progress = (
                payload.progress_percentage
                if payload.progress_percentage is not None
                else task.progress_percentage
            )
            if effective_progress != 100:
                raise TaskServiceError(
                    "Task progress must be 100% when submitting for review.",
                    status_code=400,
                )

        if target_status == "BLOCKED":
            reason = (payload.reason or "").strip()
            if not reason:
                raise TaskServiceError(
                    "A blocker reason is required when marking a task as BLOCKED.",
                    status_code=400,
                )
            record_activity(
                db,
                user_id=principal.user.id,
                project_id=task.project_id,
                task_id=task.id,
                action="TASK_BLOCKED",
                description=f"Marked task '{task.title}' as BLOCKED: {reason}",
            )

        if old_status == "BLOCKED" and target_status in ("IN_PROGRESS", "TODO"):
            resolution = (payload.reason or "Blocker resolved").strip()
            record_activity(
                db,
                user_id=principal.user.id,
                project_id=task.project_id,
                task_id=task.id,
                action="TASK_UNBLOCKED",
                description=f"Resolved blocker on '{task.title}' ({target_status}): {resolution}",
            )

    if payload.progress_percentage is not None:
        if target_status == "TODO" and payload.progress_percentage != 0:
            raise TaskServiceError(
                "Move task to IN_PROGRESS before updating progress.",
                status_code=400,
            )
        if target_status == "IN_PROGRESS" and not (1 <= payload.progress_percentage <= 99):
            raise TaskServiceError(
                "Progress while IN_PROGRESS must be between 1% and 99%. Submit for review at 100%.",
                status_code=400,
            )
        if target_status == "IN_REVIEW" and payload.progress_percentage != 100:
            raise TaskServiceError(
                "Progress must be 100% when submitting for review.",
                status_code=400,
            )
        task.progress_percentage = payload.progress_percentage

    task.status = target_status
    if target_status == "DONE":
        if task.completed_at is None:
            task.completed_at = datetime.now(timezone.utc)
    else:
        task.completed_at = None

    if target_status != old_status and target_status not in ("BLOCKED",) and not (old_status == "BLOCKED"):
        record_activity(
            db,
            user_id=principal.user.id,
            project_id=task.project_id,
            task_id=task.id,
            action="TASK_STATUS_CHANGED",
            description=(
                f"Changed task '{task.title}' status from {old_status} to {target_status} "
                f"({task.progress_percentage}%)."
            ),
        )
    elif task.progress_percentage != old_progress:
        record_activity(
            db,
            user_id=principal.user.id,
            project_id=task.project_id,
            task_id=task.id,
            action="TASK_PROGRESS_UPDATED",
            description=(
                f"Updated progress on '{task.title}' from {old_progress}% to {task.progress_percentage}%."
            ),
        )

    db.commit()
    db.refresh(task)
    return get_task_detail(db, task)


def review_task_for_principal(
    db: Session,
    task: Task,
    payload: TaskReviewRequest,
    *,
    principal: AuthenticatedPrincipal,
) -> TaskDetailResponse:
    """Approve or reject an IN_REVIEW task (assigned Project Manager or Admin)."""
    if task.status != "IN_REVIEW":
        raise TaskServiceError(
            "Only tasks in IN_REVIEW status can be approved or rejected.",
            status_code=400,
        )

    if payload.action == "APPROVE":
        task.status = "DONE"
        task.completed_at = datetime.now(timezone.utc)
        if payload.comment and payload.comment.strip():
            domain_add_comment(
                db,
                task_id=task.id,
                user_id=principal.user.id,
                content=payload.comment.strip(),
            )
        record_activity(
            db,
            user_id=principal.user.id,
            project_id=task.project_id,
            task_id=task.id,
            action="TASK_APPROVED",
            description=f"Approved task '{task.title}' and marked DONE.",
        )
    else:
        review_comment = (payload.comment or "").strip()
        if not review_comment:
            raise TaskServiceError(
                "A review comment is required when rejecting a task submission.",
                status_code=400,
            )
        task.status = "IN_PROGRESS"
        task.completed_at = None
        if task.progress_percentage == 100:
            task.progress_percentage = 99
        domain_add_comment(
            db,
            task_id=task.id,
            user_id=principal.user.id,
            content=f"[Review Rejected] {review_comment}",
        )
        record_activity(
            db,
            user_id=principal.user.id,
            project_id=task.project_id,
            task_id=task.id,
            action="TASK_REJECTED",
            description=f"Rejected task '{task.title}' and returned to IN_PROGRESS: {review_comment}",
        )

    db.commit()
    db.refresh(task)
    return get_task_detail(db, task)


def delete_task_for_principal(
    db: Session,
    task: Task,
    *,
    principal: AuthenticatedPrincipal,
) -> None:
    """Delete a task (ADMIN or assigned PM), preserving audit trail."""
    task_title = task.title
    project_id = task.project_id
    record_activity(
        db,
        user_id=principal.user.id,
        project_id=project_id,
        task_id=None,
        action="TASK_DELETED",
        description=f"Deleted task '{task_title}' ({task.id}).",
    )
    db.delete(task)
    db.commit()


def add_comment_to_task(
    db: Session,
    task: Task,
    payload: CommentCreateRequest,
    *,
    principal: AuthenticatedPrincipal,
) -> CommentResponse:
    """Add a comment to a task and record activity history."""
    try:
        comment = domain_add_comment(
            db,
            task_id=task.id,
            user_id=principal.user.id,
            content=payload.content.strip(),
        )
    except DomainValidationError as exc:
        raise TaskServiceError(str(exc), status_code=400) from exc

    record_activity(
        db,
        user_id=principal.user.id,
        project_id=task.project_id,
        task_id=task.id,
        action="TASK_COMMENTED",
        description=f"Commented on task '{task.title}'.",
    )
    db.commit()
    db.refresh(comment)
    return CommentResponse(
        id=comment.id,
        task_id=comment.task_id,
        user_id=comment.user_id,
        author_name=principal.user.full_name,
        author_email=principal.user.email,
        content=comment.content,
        created_at=comment.created_at,
        updated_at=comment.updated_at,
    )
