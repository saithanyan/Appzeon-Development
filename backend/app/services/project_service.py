"""Project and team membership management service."""

import math
import uuid
from typing import List, Optional

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.dependencies.auth import AuthenticatedPrincipal
from app.models import (
    ActivityLog,
    Project,
    ProjectMember,
    Task,
    User,
    VALID_PROJECT_STATUSES,
)
from app.schemas.project import (
    PaginatedProjectsResponse,
    ProjectCreateRequest,
    ProjectDetailResponse,
    ProjectMemberResponse,
    ProjectResponse,
    ProjectUpdateRequest,
    UserSummary,
)
from app.services.domain_service import (
    DomainValidationError,
    add_project_member,
    create_project as domain_create_project,
    record_activity,
)


class ProjectServiceError(Exception):
    """Domain/service error mapped to an HTTP status code."""

    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.status_code = status_code


def _to_project_response(db: Session, project: Project) -> ProjectResponse:
    manager_summary = None
    if project.project_manager_id is not None:
        manager = db.get(User, project.project_manager_id)
        if manager is not None:
            manager_summary = UserSummary.model_validate(manager)

    member_count = (
        db.scalar(
            select(func.count(ProjectMember.id)).where(
                ProjectMember.project_id == project.id
            )
        )
        or 0
    )

    return ProjectResponse(
        id=project.id,
        name=project.name,
        description=project.description,
        status=project.status,
        start_date=project.start_date,
        end_date=project.end_date,
        created_by=project.created_by,
        project_manager_id=project.project_manager_id,
        project_manager=manager_summary,
        member_count=member_count,
        created_at=project.created_at,
        updated_at=project.updated_at,
    )


def get_project_detail(db: Session, project: Project) -> ProjectDetailResponse:
    """Return full project details including team members."""
    base = _to_project_response(db, project)
    rows = db.execute(
        select(ProjectMember, User)
        .join(User, ProjectMember.user_id == User.id)
        .where(ProjectMember.project_id == project.id)
        .order_by(ProjectMember.assigned_at.asc())
    ).all()

    members = [
        ProjectMemberResponse(
            id=membership.id,
            user_id=user.id,
            full_name=user.full_name,
            email=user.email,
            assigned_at=membership.assigned_at,
        )
        for membership, user in rows
    ]
    return ProjectDetailResponse(**base.model_dump(), members=members)


def list_projects_for_principal(
    db: Session,
    principal: AuthenticatedPrincipal,
    *,
    search: Optional[str] = None,
    status: Optional[str] = None,
    page: int = 1,
    page_size: int = 10,
) -> PaginatedProjectsResponse:
    """List projects scoped to the authenticated user's role and membership."""
    if status is not None and status not in VALID_PROJECT_STATUSES:
        raise ProjectServiceError(f"Invalid project status: {status}", status_code=400)

    query = select(Project)

    if "ADMIN" not in principal.roles:
        member_project_ids = select(ProjectMember.project_id).where(
            ProjectMember.user_id == principal.user.id
        )
        if "PROJECT_MANAGER" in principal.roles:
            query = query.where(
                or_(
                    Project.project_manager_id == principal.user.id,
                    Project.id.in_(member_project_ids),
                )
            )
        else:
            query = query.where(Project.id.in_(member_project_ids))

    if search:
        pattern = f"%{search.strip()}%"
        query = query.where(
            or_(
                Project.name.ilike(pattern),
                Project.description.ilike(pattern),
            )
        )
    if status is not None:
        query = query.where(Project.status == status)

    query = query.order_by(Project.created_at.desc())
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1
    offset = (page - 1) * page_size

    rows = db.scalars(query.offset(offset).limit(page_size)).all()
    items = [_to_project_response(db, row) for row in rows]

    return PaginatedProjectsResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


def create_project(
    db: Session,
    payload: ProjectCreateRequest,
    *,
    actor: User,
) -> ProjectDetailResponse:
    """Create a project, validate dates and manager, and record an activity log."""
    if payload.start_date and payload.end_date and payload.end_date < payload.start_date:
        raise ProjectServiceError(
            "Project end_date cannot be earlier than start_date.",
            status_code=400,
        )

    try:
        project = domain_create_project(
            db,
            name=payload.name.strip(),
            description=payload.description,
            status=payload.status,
            start_date=payload.start_date,
            end_date=payload.end_date,
            created_by=actor.id,
            project_manager_id=payload.project_manager_id,
        )
    except DomainValidationError as exc:
        raise ProjectServiceError(str(exc), status_code=400) from exc

    record_activity(
        db,
        user_id=actor.id,
        project_id=project.id,
        action="PROJECT_CREATED",
        description=f"Created project '{project.name}'.",
    )
    db.commit()
    db.refresh(project)
    return get_project_detail(db, project)


def update_project(
    db: Session,
    project: Project,
    payload: ProjectUpdateRequest,
    *,
    principal: AuthenticatedPrincipal,
) -> ProjectDetailResponse:
    """Update a project; only ADMIN may reassign project_manager_id."""
    if (
        payload.project_manager_id is not None
        and payload.project_manager_id != project.project_manager_id
        and "ADMIN" not in principal.roles
    ):
        raise ProjectServiceError(
            "Only administrators can reassign the project manager.",
            status_code=403,
        )

    new_start = payload.start_date if payload.start_date is not None else project.start_date
    new_end = payload.end_date if payload.end_date is not None else project.end_date
    if new_start and new_end and new_end < new_start:
        raise ProjectServiceError(
            "Project end_date cannot be earlier than start_date.",
            status_code=400,
        )

    if payload.project_manager_id is not None:
        manager = db.get(User, payload.project_manager_id)
        if manager is None or not manager.is_active:
            raise ProjectServiceError(
                "Project manager does not exist or is inactive.",
                status_code=400,
            )
        project.project_manager_id = payload.project_manager_id

    if payload.name is not None:
        project.name = payload.name.strip()
    if payload.description is not None:
        project.description = payload.description
    if payload.status is not None:
        project.status = payload.status
    if payload.start_date is not None:
        project.start_date = payload.start_date
    if payload.end_date is not None:
        project.end_date = payload.end_date

    record_activity(
        db,
        user_id=principal.user.id,
        project_id=project.id,
        action="PROJECT_UPDATED",
        description=f"Updated project '{project.name}'.",
    )
    db.commit()
    db.refresh(project)
    return get_project_detail(db, project)


def delete_project(
    db: Session,
    project_id: uuid.UUID,
    *,
    actor: User,
) -> None:
    """Delete a project (ADMIN only), preserving audit trail with SET NULL."""
    project = db.get(Project, project_id)
    if project is None:
        raise ProjectServiceError("Project not found.", status_code=404)

    project_name = project.name
    record_activity(
        db,
        user_id=actor.id,
        project_id=None,
        action="PROJECT_DELETED",
        description=f"Deleted project '{project_name}' ({project.id}).",
    )
    db.delete(project)
    db.commit()


def add_member_to_project(
    db: Session,
    project: Project,
    user_id: uuid.UUID,
    *,
    actor: User,
) -> ProjectDetailResponse:
    """Add an active user to a project team."""
    try:
        add_project_member(db, project.id, user_id)
    except DomainValidationError as exc:
        msg = str(exc)
        code = 409 if "already a member" in msg else 400
        raise ProjectServiceError(msg, status_code=code) from exc

    member = db.get(User, user_id)
    record_activity(
        db,
        user_id=actor.id,
        project_id=project.id,
        action="PROJECT_MEMBER_ADDED",
        description=f"Added {member.email if member else user_id} to project '{project.name}'.",
    )
    db.commit()
    db.refresh(project)
    return get_project_detail(db, project)


def remove_member_from_project(
    db: Session,
    project: Project,
    user_id: uuid.UUID,
    *,
    actor: User,
) -> ProjectDetailResponse:
    """Remove a user from a project team."""
    membership = db.scalar(
        select(ProjectMember).where(
            ProjectMember.project_id == project.id,
            ProjectMember.user_id == user_id,
        )
    )
    if membership is None:
        raise ProjectServiceError(
            "User is not a member of this project.",
            status_code=404,
        )

    member = db.get(User, user_id)
    open_tasks = db.scalars(
        select(Task).where(
            Task.project_id == project.id,
            Task.assigned_to == user_id,
            Task.status != "DONE",
        )
    ).all()
    for open_task in open_tasks:
        open_task.assigned_to = None
        record_activity(
            db,
            user_id=actor.id,
            project_id=project.id,
            task_id=open_task.id,
            action="TASK_ASSIGNED",
            description=(
                f"Unassigned task '{open_task.title}' after removing "
                f"{member.email if member else user_id} from project '{project.name}'."
            ),
        )

    db.delete(membership)
    record_activity(
        db,
        user_id=actor.id,
        project_id=project.id,
        action="PROJECT_MEMBER_REMOVED",
        description=f"Removed {member.email if member else user_id} from project '{project.name}'.",
    )
    db.commit()
    db.refresh(project)
    return get_project_detail(db, project)


def list_assignable_users(db: Session) -> List[UserSummary]:
    """Return active users for project manager / member assignment selectors."""
    users = db.scalars(
        select(User).where(User.is_active.is_(True)).order_by(User.full_name.asc())
    ).all()
    return [UserSummary.model_validate(u) for u in users]
