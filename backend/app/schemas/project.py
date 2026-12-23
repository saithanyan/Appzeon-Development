import uuid
from datetime import date, datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

ProjectStatus = Literal["PLANNED", "ACTIVE", "ON_HOLD", "COMPLETED", "ARCHIVED"]


class UserSummary(BaseModel):
    """Minimal user summary for project manager and member displays."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    full_name: str
    email: str
    is_active: bool


class ProjectMemberResponse(BaseModel):
    """Serialized project membership record."""

    id: uuid.UUID
    user_id: uuid.UUID
    full_name: str
    email: str
    assigned_at: datetime


class ProjectCreateRequest(BaseModel):
    """Request payload for creating a new project."""

    name: str = Field(..., min_length=2, max_length=255)
    description: Optional[str] = None
    status: ProjectStatus = "PLANNED"
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    project_manager_id: Optional[uuid.UUID] = None


class ProjectUpdateRequest(BaseModel):
    """Request payload for updating an existing project."""

    name: Optional[str] = Field(None, min_length=2, max_length=255)
    description: Optional[str] = None
    status: Optional[ProjectStatus] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    project_manager_id: Optional[uuid.UUID] = None


class ProjectMemberAddRequest(BaseModel):
    """Request payload for adding a user to a project."""

    user_id: uuid.UUID


class ProjectResponse(BaseModel):
    """Serialized project summary."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    description: Optional[str] = None
    status: str
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    created_by: uuid.UUID
    project_manager_id: Optional[uuid.UUID] = None
    project_manager: Optional[UserSummary] = None
    member_count: int = 0
    created_at: datetime
    updated_at: datetime


class ProjectDetailResponse(ProjectResponse):
    """Serialized project details including assigned team members."""

    members: List[ProjectMemberResponse] = Field(default_factory=list)


class PaginatedProjectsResponse(BaseModel):
    """Paginated project listing response."""

    items: List[ProjectResponse]
    total: int
    page: int
    page_size: int
    total_pages: int
