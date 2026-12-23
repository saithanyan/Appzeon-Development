import uuid
from datetime import date, datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.project import UserSummary

TaskPriority = Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"]
TaskStatus = Literal["TODO", "IN_PROGRESS", "IN_REVIEW", "DONE", "BLOCKED"]


class TaskCreateRequest(BaseModel):
    """Request payload for creating a new task in a project."""

    project_id: uuid.UUID
    title: str = Field(..., min_length=2, max_length=255)
    description: Optional[str] = None
    assigned_to: Optional[uuid.UUID] = None
    priority: TaskPriority = "MEDIUM"
    status: TaskStatus = "TODO"
    progress_percentage: int = Field(0, ge=0, le=100)
    start_date: Optional[date] = None
    due_date: Optional[date] = None


class TaskUpdateRequest(BaseModel):
    """Request payload for updating task details (ADMIN or assigned PM)."""

    title: Optional[str] = Field(None, min_length=2, max_length=255)
    description: Optional[str] = None
    assigned_to: Optional[uuid.UUID] = None
    priority: Optional[TaskPriority] = None
    status: Optional[TaskStatus] = None
    progress_percentage: Optional[int] = Field(None, ge=0, le=100)
    start_date: Optional[date] = None
    due_date: Optional[date] = None


class TaskStatusUpdateRequest(BaseModel):
    """Request payload for updating task status, progress, or blocker reason."""

    status: Optional[TaskStatus] = None
    progress_percentage: Optional[int] = Field(None, ge=0, le=100)
    reason: Optional[str] = Field(None, max_length=1000)


class TaskReviewRequest(BaseModel):
    """Request payload for Project Manager review of an IN_REVIEW task."""

    action: Literal["APPROVE", "REJECT"]
    comment: Optional[str] = Field(None, max_length=4000)


class CommentCreateRequest(BaseModel):
    """Request payload for posting a comment on a task."""

    content: str = Field(..., min_length=1, max_length=4000)


class CommentResponse(BaseModel):
    """Serialized task comment."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    task_id: uuid.UUID
    user_id: uuid.UUID
    author_name: str
    author_email: str
    content: str
    created_at: datetime
    updated_at: datetime


class ActivityLogResponse(BaseModel):
    """Serialized activity log entry."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    actor_name: str
    actor_email: str
    project_id: Optional[uuid.UUID] = None
    task_id: Optional[uuid.UUID] = None
    action: str
    description: str
    created_at: datetime


class TaskResponse(BaseModel):
    """Serialized task summary."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    project_id: uuid.UUID
    project_name: str
    title: str
    description: Optional[str] = None
    assigned_to: Optional[uuid.UUID] = None
    assignee: Optional[UserSummary] = None
    created_by: uuid.UUID
    priority: str
    status: str
    progress_percentage: int
    start_date: Optional[date] = None
    due_date: Optional[date] = None
    completed_at: Optional[datetime] = None
    is_overdue: bool = False
    created_at: datetime
    updated_at: datetime


class TaskDetailResponse(TaskResponse):
    """Serialized task details including comments and activity history."""

    comments: List[CommentResponse] = Field(default_factory=list)
    activities: List[ActivityLogResponse] = Field(default_factory=list)


class PaginatedTasksResponse(BaseModel):
    """Paginated task listing response."""

    items: List[TaskResponse]
    total: int
    page: int
    page_size: int
    total_pages: int
