import uuid
from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

RealmRole = Literal["ADMIN", "PROJECT_MANAGER", "DEVELOPER"]
ALLOWED_REALM_ROLES = ("ADMIN", "PROJECT_MANAGER", "DEVELOPER")


class UserCreateRequest(BaseModel):
    """Request payload for creating a new APPZEON user via Keycloak."""

    full_name: str = Field(..., min_length=2, max_length=255)
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=8, max_length=128)
    role: RealmRole = "DEVELOPER"
    is_active: bool = True


class UserUpdateRequest(BaseModel):
    """Request payload for updating a user's profile details."""

    full_name: Optional[str] = Field(None, min_length=2, max_length=255)
    email: Optional[str] = Field(None, min_length=5, max_length=255)


class UserRoleUpdateRequest(BaseModel):
    """Request payload for assigning a Keycloak realm role."""

    role: RealmRole


class UserStatusUpdateRequest(BaseModel):
    """Request payload for activating or deactivating a user."""

    is_active: bool


class UserResponse(BaseModel):
    """Serialized user profile combined with Keycloak realm roles."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    keycloak_user_id: str
    full_name: str
    email: str
    is_active: bool
    roles: List[str] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class PaginatedUsersResponse(BaseModel):
    """Paginated user listing response."""

    items: List[UserResponse]
    total: int
    page: int
    page_size: int
    total_pages: int
