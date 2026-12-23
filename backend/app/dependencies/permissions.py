"""Reusable role-based and resource-level access control (RBAC) dependencies."""

import uuid
from typing import Callable

from fastapi import Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.dependencies.auth import AuthenticatedPrincipal, get_current_principal
from app.models.project import Project
from app.models.project_member import ProjectMember
from app.models.task import Task


def require_roles(*allowed_roles: str) -> Callable[[AuthenticatedPrincipal], AuthenticatedPrincipal]:
    """Build a FastAPI dependency enforcing at least one allowed Keycloak realm role."""

    def _role_dependency(
        principal: AuthenticatedPrincipal = Depends(get_current_principal),
    ) -> AuthenticatedPrincipal:
        if not any(role in principal.roles for role in allowed_roles):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient permissions for this resource.",
            )
        return principal

    return _role_dependency


require_authenticated = get_current_principal
require_admin = require_roles("ADMIN")
require_project_manager = require_roles("ADMIN", "PROJECT_MANAGER")
require_developer = require_roles("ADMIN", "DEVELOPER")


def _is_project_member(db: Session, project_id: uuid.UUID, user_id: uuid.UUID) -> bool:
    return (
        db.scalar(
            select(ProjectMember.id).where(
                ProjectMember.project_id == project_id,
                ProjectMember.user_id == user_id,
            )
        )
        is not None
    )


def authorize_project_access(
    project_id: uuid.UUID,
    principal: AuthenticatedPrincipal,
    db: Session,
    *,
    require_manage: bool = False,
) -> Project:
    """Verify the principal can access or manage the target project."""
    project = db.get(Project, project_id)
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found.",
        )

    if "ADMIN" in principal.roles:
        return project

    if (
        "PROJECT_MANAGER" in principal.roles
        and project.project_manager_id == principal.user.id
    ):
        return project

    if not require_manage and "DEVELOPER" in principal.roles:
        if _is_project_member(db, project.id, principal.user.id):
            return project

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You do not have permission to access this project.",
    )


def authorize_task_access(
    task_id: uuid.UUID,
    principal: AuthenticatedPrincipal,
    db: Session,
    *,
    require_manage: bool = False,
) -> Task:
    """Verify the principal can access or manage the target task."""
    task = db.get(Task, task_id)
    if task is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Task not found.",
        )

    if "ADMIN" in principal.roles:
        return task

    project = db.get(Project, task.project_id)
    if (
        project is not None
        and "PROJECT_MANAGER" in principal.roles
        and project.project_manager_id == principal.user.id
    ):
        return task

    if not require_manage and "DEVELOPER" in principal.roles:
        if (
            task.assigned_to == principal.user.id
            and _is_project_member(db, task.project_id, principal.user.id)
        ):
            return task

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You do not have permission to access this task.",
    )


def get_authorized_project(
    project_id: uuid.UUID,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> Project:
    """FastAPI dependency returning a project if the user has read/member access."""
    return authorize_project_access(project_id, principal, db, require_manage=False)


def get_managed_project(
    project_id: uuid.UUID,
    principal: AuthenticatedPrincipal = Depends(require_project_manager),
    db: Session = Depends(get_db),
) -> Project:
    """FastAPI dependency returning a project only if the user is ADMIN or its assigned PM."""
    return authorize_project_access(project_id, principal, db, require_manage=True)


def get_authorized_task(
    task_id: uuid.UUID,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> Task:
    """FastAPI dependency returning a task if the user is ADMIN, its PM, or assigned member."""
    return authorize_task_access(task_id, principal, db, require_manage=False)


def get_managed_task(
    task_id: uuid.UUID,
    principal: AuthenticatedPrincipal = Depends(require_project_manager),
    db: Session = Depends(get_db),
) -> Task:
    """FastAPI dependency returning a task only if the user is ADMIN or its project's PM."""
    return authorize_task_access(task_id, principal, db, require_manage=True)
