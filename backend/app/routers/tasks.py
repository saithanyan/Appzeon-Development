import uuid
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.dependencies.auth import AuthenticatedPrincipal
from app.dependencies.permissions import (
    get_authorized_task,
    get_managed_task,
    require_authenticated,
    require_project_manager,
)
from app.models import Task
from app.schemas.task import (
    ActivityLogResponse,
    CommentCreateRequest,
    CommentResponse,
    PaginatedTasksResponse,
    TaskCreateRequest,
    TaskDetailResponse,
    TaskReviewRequest,
    TaskStatusUpdateRequest,
    TaskUpdateRequest,
)
from app.services import task_service
from app.services.task_service import TaskServiceError

router = APIRouter(prefix="/tasks", tags=["Task Management"])


@router.get("", response_model=PaginatedTasksResponse)
def list_tasks(
    search: Optional[str] = Query(None, description="Search by task title or description"),
    project_id: Optional[uuid.UUID] = Query(None, description="Filter by project ID"),
    status_filter: Optional[str] = Query(None, alias="status", description="Filter by task status"),
    priority: Optional[str] = Query(None, description="Filter by task priority"),
    sort_by: str = Query("created_at_desc", description="Sort order: due_date_asc, due_date_desc, created_at_desc"),
    page: int = Query(1, ge=1, description="Page number"),
    page_size: int = Query(10, ge=1, le=100, description="Items per page"),
    principal: AuthenticatedPrincipal = Depends(require_authenticated),
    db: Session = Depends(get_db),
) -> PaginatedTasksResponse:
    """List tasks scoped to the authenticated user's role and assignment."""
    try:
        return task_service.list_tasks_for_principal(
            db,
            principal,
            search=search,
            project_id=project_id,
            status=status_filter,
            priority=priority,
            sort_by=sort_by,
            page=page,
            page_size=page_size,
        )
    except TaskServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@router.post("", response_model=TaskDetailResponse, status_code=status.HTTP_201_CREATED)
def create_task(
    payload: TaskCreateRequest,
    principal: AuthenticatedPrincipal = Depends(require_project_manager),
    db: Session = Depends(get_db),
) -> TaskDetailResponse:
    """Create a task within a managed project (ADMIN or assigned PM)."""
    try:
        return task_service.create_task_for_principal(db, payload, principal=principal)
    except TaskServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@router.get("/{task_id}", response_model=TaskDetailResponse)
def get_task(
    task: Task = Depends(get_authorized_task),
    db: Session = Depends(get_db),
) -> TaskDetailResponse:
    """Retrieve task details, comments, and activity history."""
    return task_service.get_task_detail(db, task)


@router.patch("/{task_id}", response_model=TaskDetailResponse)
def update_task(
    payload: TaskUpdateRequest,
    task: Task = Depends(get_managed_task),
    principal: AuthenticatedPrincipal = Depends(require_project_manager),
    db: Session = Depends(get_db),
) -> TaskDetailResponse:
    """Update task fields and assignment (ADMIN or assigned PM)."""
    try:
        return task_service.update_task_for_principal(
            db, task, payload, principal=principal
        )
    except TaskServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@router.patch("/{task_id}/status", response_model=TaskDetailResponse)
def update_task_status(
    payload: TaskStatusUpdateRequest,
    task: Task = Depends(get_authorized_task),
    principal: AuthenticatedPrincipal = Depends(require_authenticated),
    db: Session = Depends(get_db),
) -> TaskDetailResponse:
    """Update task status, progress, or blocker reason."""
    try:
        return task_service.update_task_status_for_principal(
            db, task, payload, principal=principal
        )
    except TaskServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@router.post("/{task_id}/review", response_model=TaskDetailResponse)
def review_task(
    payload: TaskReviewRequest,
    task: Task = Depends(get_managed_task),
    principal: AuthenticatedPrincipal = Depends(require_project_manager),
    db: Session = Depends(get_db),
) -> TaskDetailResponse:
    """Approve or reject an IN_REVIEW task submission (ADMIN or assigned PM)."""
    try:
        return task_service.review_task_for_principal(
            db, task, payload, principal=principal
        )
    except TaskServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@router.delete("/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_task(
    task: Task = Depends(get_managed_task),
    principal: AuthenticatedPrincipal = Depends(require_project_manager),
    db: Session = Depends(get_db),
) -> None:
    """Delete a task (ADMIN or assigned PM)."""
    task_service.delete_task_for_principal(db, task, principal=principal)


@router.get("/{task_id}/comments", response_model=List[CommentResponse])
def list_comments(
    task: Task = Depends(get_authorized_task),
    db: Session = Depends(get_db),
) -> List[CommentResponse]:
    """List comments for an authorized task."""
    return task_service.list_task_comments(db, task.id)


@router.post(
    "/{task_id}/comments",
    response_model=CommentResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_comment(
    payload: CommentCreateRequest,
    task: Task = Depends(get_authorized_task),
    principal: AuthenticatedPrincipal = Depends(require_authenticated),
    db: Session = Depends(get_db),
) -> CommentResponse:
    """Add a comment to an authorized task."""
    try:
        return task_service.add_comment_to_task(
            db, task, payload, principal=principal
        )
    except TaskServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@router.get("/{task_id}/activity", response_model=List[ActivityLogResponse])
def list_task_activity(
    task: Task = Depends(get_authorized_task),
    db: Session = Depends(get_db),
) -> List[ActivityLogResponse]:
    """List activity history for an authorized task."""
    return task_service.list_task_activities(db, task.id)
