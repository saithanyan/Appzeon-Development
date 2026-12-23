"""Domain validation and transactional persistence helpers."""

import uuid
from datetime import date, datetime, timezone
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    ActivityLog,
    Comment,
    Project,
    ProjectMember,
    Task,
    User,
    VALID_PROJECT_STATUSES,
    VALID_TASK_PRIORITIES,
    VALID_TASK_STATUSES,
)


class DomainValidationError(ValueError):
    """Raised when a cross-table or domain business rule is violated."""


def deactivate_user(db: Session, user_id: uuid.UUID) -> User:
    """Deactivate a user profile without hard-deleting historical records."""
    user = db.get(User, user_id)
    if user is None:
        raise DomainValidationError("User not found.")
    user.is_active = False
    db.flush()
    return user


def add_project_member(
    db: Session,
    project_id: uuid.UUID,
    user_id: uuid.UUID,
) -> ProjectMember:
    """Assign an active user to a project, preventing duplicate membership."""
    project = db.get(Project, project_id)
    if project is None:
        raise DomainValidationError("Project does not exist.")

    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise DomainValidationError("User does not exist or is inactive.")

    existing = db.scalar(
        select(ProjectMember).where(
            ProjectMember.project_id == project_id,
            ProjectMember.user_id == user_id,
        )
    )
    if existing is not None:
        raise DomainValidationError("User is already a member of this project.")

    membership = ProjectMember(project_id=project_id, user_id=user_id)
    db.add(membership)
    db.flush()
    return membership


def create_project(
    db: Session,
    *,
    name: str,
    created_by: uuid.UUID,
    project_manager_id: Optional[uuid.UUID] = None,
    description: Optional[str] = None,
    status: str = "PLANNED",
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
) -> Project:
    """Create a project after verifying creator and optional project manager."""
    if status not in VALID_PROJECT_STATUSES:
        raise DomainValidationError(f"Invalid project status: {status}")

    creator = db.get(User, created_by)
    if creator is None or not creator.is_active:
        raise DomainValidationError("Creator user does not exist or is inactive.")

    if project_manager_id is not None:
        manager = db.get(User, project_manager_id)
        if manager is None or not manager.is_active:
            raise DomainValidationError("Project manager does not exist or is inactive.")

    project = Project(
        name=name,
        description=description,
        status=status,
        start_date=start_date,
        end_date=end_date,
        created_by=created_by,
        project_manager_id=project_manager_id,
    )
    db.add(project)
    db.flush()
    return project


def create_task(
    db: Session,
    *,
    project_id: uuid.UUID,
    title: str,
    created_by: uuid.UUID,
    assigned_to: Optional[uuid.UUID] = None,
    description: Optional[str] = None,
    priority: str = "MEDIUM",
    status: str = "TODO",
    progress_percentage: int = 0,
    start_date: Optional[date] = None,
    due_date: Optional[date] = None,
) -> Task:
    """Create a task, ensuring assignee belongs to the target project."""
    if priority not in VALID_TASK_PRIORITIES:
        raise DomainValidationError(f"Invalid task priority: {priority}")
    if status not in VALID_TASK_STATUSES:
        raise DomainValidationError(f"Invalid task status: {status}")
    if not (0 <= progress_percentage <= 100):
        raise DomainValidationError("Task progress_percentage must be between 0 and 100.")

    project = db.get(Project, project_id)
    if project is None:
        raise DomainValidationError("Project does not exist.")

    creator = db.get(User, created_by)
    if creator is None or not creator.is_active:
        raise DomainValidationError("Creator user does not exist or is inactive.")

    if assigned_to is not None:
        is_member = db.scalar(
            select(ProjectMember.id).where(
                ProjectMember.project_id == project_id,
                ProjectMember.user_id == assigned_to,
            )
        )
        if is_member is None:
            raise DomainValidationError(
                "User must be a member of the project before being assigned a task."
            )

    completed_at = datetime.now(timezone.utc) if status == "DONE" else None
    task = Task(
        project_id=project_id,
        title=title,
        description=description,
        assigned_to=assigned_to,
        created_by=created_by,
        priority=priority,
        status=status,
        progress_percentage=progress_percentage,
        start_date=start_date,
        due_date=due_date,
        completed_at=completed_at,
    )
    db.add(task)
    db.flush()
    return task


def add_comment(
    db: Session,
    *,
    task_id: uuid.UUID,
    user_id: uuid.UUID,
    content: str,
) -> Comment:
    """Attach a comment to an existing task by an active user."""
    task = db.get(Task, task_id)
    if task is None:
        raise DomainValidationError("Task does not exist.")

    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise DomainValidationError("User does not exist or is inactive.")

    comment = Comment(task_id=task_id, user_id=user_id, content=content)
    db.add(comment)
    db.flush()
    return comment


def record_activity(
    db: Session,
    *,
    user_id: uuid.UUID,
    action: str,
    description: str,
    project_id: Optional[uuid.UUID] = None,
    task_id: Optional[uuid.UUID] = None,
) -> ActivityLog:
    """Record an immutable audit entry for user activity."""
    user = db.get(User, user_id)
    if user is None:
        raise DomainValidationError("User does not exist.")

    log_entry = ActivityLog(
        user_id=user_id,
        project_id=project_id,
        task_id=task_id,
        action=action,
        description=description,
    )
    db.add(log_entry)
    db.flush()
    return log_entry
