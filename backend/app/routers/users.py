import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.dependencies.auth import AuthenticatedPrincipal
from app.dependencies.permissions import require_admin
from app.schemas.user import (
    PaginatedUsersResponse,
    UserCreateRequest,
    UserResponse,
    UserRoleUpdateRequest,
    UserStatusUpdateRequest,
    UserUpdateRequest,
)
from app.services import user_service
from app.services.user_service import UserServiceError

router = APIRouter(prefix="/users", tags=["User Management"])


@router.get("", response_model=PaginatedUsersResponse)
def list_users(
    search: Optional[str] = Query(None, description="Search by full name or email"),
    is_active: Optional[bool] = Query(None, description="Filter by active status"),
    role: Optional[str] = Query(None, description="Filter by Keycloak realm role"),
    page: int = Query(1, ge=1, description="Page number"),
    page_size: int = Query(10, ge=1, le=100, description="Items per page"),
    _principal: AuthenticatedPrincipal = Depends(require_admin),
    db: Session = Depends(get_db),
) -> PaginatedUsersResponse:
    """List APPZEON users with search, filtering, and pagination (ADMIN only)."""
    try:
        return user_service.list_users(
            db,
            search=search,
            is_active=is_active,
            role=role,
            page=page,
            page_size=page_size,
        )
    except UserServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@router.get("/{user_id}", response_model=UserResponse)
def get_user(
    user_id: uuid.UUID,
    _principal: AuthenticatedPrincipal = Depends(require_admin),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Retrieve a user's details and Keycloak realm roles (ADMIN only)."""
    try:
        return user_service.get_user_by_id(db, user_id)
    except UserServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@router.post("", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserCreateRequest,
    principal: AuthenticatedPrincipal = Depends(require_admin),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Create a user in Keycloak and synchronize into PostgreSQL (ADMIN only)."""
    try:
        return user_service.create_user(db, payload, actor=principal.user)
    except UserServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@router.patch("/{user_id}", response_model=UserResponse)
def update_user(
    user_id: uuid.UUID,
    payload: UserUpdateRequest,
    principal: AuthenticatedPrincipal = Depends(require_admin),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Update user profile details in Keycloak and PostgreSQL (ADMIN only)."""
    try:
        return user_service.update_user(db, user_id, payload, actor=principal.user)
    except UserServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@router.patch("/{user_id}/role", response_model=UserResponse)
def update_user_role(
    user_id: uuid.UUID,
    payload: UserRoleUpdateRequest,
    principal: AuthenticatedPrincipal = Depends(require_admin),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Assign a Keycloak realm role to a user (ADMIN only)."""
    try:
        return user_service.update_user_role(db, user_id, payload, actor=principal.user)
    except UserServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@router.patch("/{user_id}/status", response_model=UserResponse)
def update_user_status(
    user_id: uuid.UUID,
    payload: UserStatusUpdateRequest,
    principal: AuthenticatedPrincipal = Depends(require_admin),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Activate or deactivate a user in Keycloak and PostgreSQL (ADMIN only)."""
    try:
        return user_service.update_user_status(db, user_id, payload, actor=principal.user)
    except UserServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
