import uuid
from typing import List, Optional

from pydantic import BaseModel


class AuthenticatedUserResponse(BaseModel):
    """Profile and Keycloak roles for the authenticated user."""

    id: uuid.UUID
    keycloak_user_id: str
    full_name: str
    email: str
    username: Optional[str] = None
    is_active: bool
    roles: List[str]


class RoleCheckResponse(BaseModel):
    """Response payload for role-protected verification endpoints."""

    status: str
    required_roles: List[str]
    user_id: uuid.UUID
    roles: List[str]
