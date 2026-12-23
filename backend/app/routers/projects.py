import uuid
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.dependencies.auth import AuthenticatedPrincipal
from app.dependencies.permissions import (
    get_authorized_project,
    get_managed_project,
    require_admin,
    require_authenticated,
    require_project_manager,
)
from app.models import Project
from app.schemas.project import (
    PaginatedProjectsResponse,
    ProjectCreateRequest,
    ProjectDetailResponse,
    ProjectMemberAddRequest,
    ProjectUpdateRequest,
    UserSummary,
)
from app.services import project_service
from app.services.project_service import ProjectServiceError

router = APIRouter(prefix="/projects", tags=["Project Management"])


@router.get("/assignable-users", response_model=List[UserSummary])
def get_assignable_users(
    _principal: AuthenticatedPrincipal = Depends(require_project_manager),
    db: Session = Depends(get_db),
) -> List[UserSummary]:
    """List active users available for project manager or team assignment."""
    return project_service.list_assignable_users(db)


@router.get("", response_model=PaginatedProjectsResponse)
def list_projects(
    search: Optional[str] = Query(None, description="Search by project name or description"),
    status_filter: Optional[str] = Query(None, alias="status", description="Filter by project status"),
    page: int = Query(1, ge=1, description="Page number"),
    page_size: int = Query(10, ge=1, le=100, description="Items per page"),
    principal: AuthenticatedPrincipal = Depends(require_authenticated),
    db: Session = Depends(get_db),
) -> PaginatedProjectsResponse:
    """List projects visible to the authenticated user's role and membership."""
    try:
        return project_service.list_projects_for_principal(
            db,
            principal,
            search=search,
            status=status_filter,
            page=page,
            page_size=page_size,
        )
    except ProjectServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@router.get("/{project_id}", response_model=ProjectDetailResponse)
def get_project(
    project: Project = Depends(get_authorized_project),
    db: Session = Depends(get_db),
) -> ProjectDetailResponse:
    """Retrieve project details and team members if authorized."""
    return project_service.get_project_detail(db, project)


@router.post("", response_model=ProjectDetailResponse, status_code=status.HTTP_201_CREATED)
def create_project(
    payload: ProjectCreateRequest,
    principal: AuthenticatedPrincipal = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ProjectDetailResponse:
    """Create a new project (ADMIN only)."""
    try:
        return project_service.create_project(db, payload, actor=principal.user)
    except ProjectServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@router.patch("/{project_id}", response_model=ProjectDetailResponse)
def update_project(
    payload: ProjectUpdateRequest,
    project: Project = Depends(get_managed_project),
    principal: AuthenticatedPrincipal = Depends(require_project_manager),
    db: Session = Depends(get_db),
) -> ProjectDetailResponse:
    """Update project details (ADMIN or assigned PROJECT_MANAGER)."""
    try:
        return project_service.update_project(db, project, payload, principal=principal)
    except ProjectServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(
    project_id: uuid.UUID,
    principal: AuthenticatedPrincipal = Depends(require_admin),
    db: Session = Depends(get_db),
) -> None:
    """Delete a project (ADMIN only)."""
    try:
        project_service.delete_project(db, project_id, actor=principal.user)
    except ProjectServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@router.post(
    "/{project_id}/members",
    response_model=ProjectDetailResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_project_member(
    payload: ProjectMemberAddRequest,
    project: Project = Depends(get_managed_project),
    principal: AuthenticatedPrincipal = Depends(require_project_manager),
    db: Session = Depends(get_db),
) -> ProjectDetailResponse:
    """Add a developer/user to a project team (ADMIN or assigned PROJECT_MANAGER)."""
    try:
        return project_service.add_member_to_project(
            db, project, payload.user_id, actor=principal.user
        )
    except ProjectServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@router.delete("/{project_id}/members/{user_id}", response_model=ProjectDetailResponse)
def remove_project_member(
    user_id: uuid.UUID,
    project: Project = Depends(get_managed_project),
    principal: AuthenticatedPrincipal = Depends(require_project_manager),
    db: Session = Depends(get_db),
) -> ProjectDetailResponse:
    """Remove a member from a project team (ADMIN or assigned PROJECT_MANAGER)."""
    try:
        return project_service.remove_member_from_project(
            db, project, user_id, actor=principal.user
        )
    except ProjectServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
