"""User management service coordinating PostgreSQL and Keycloak."""

import math
import uuid
from typing import Optional

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.models import ActivityLog, User
from app.schemas.user import (
    ALLOWED_REALM_ROLES,
    PaginatedUsersResponse,
    UserCreateRequest,
    UserResponse,
    UserRoleUpdateRequest,
    UserStatusUpdateRequest,
    UserUpdateRequest,
)
from app.services.keycloak_admin_service import KeycloakAdminError, keycloak_admin


class UserServiceError(Exception):
    """Domain/service error mapped to an HTTP status code."""

    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.status_code = status_code


def _to_user_response(user: User, roles: list[str]) -> UserResponse:
    return UserResponse(
        id=user.id,
        keycloak_user_id=user.keycloak_user_id,
        full_name=user.full_name,
        email=user.email,
        is_active=user.is_active,
        roles=roles,
        created_at=user.created_at,
        updated_at=user.updated_at,
    )


def list_users(
    db: Session,
    *,
    search: Optional[str] = None,
    is_active: Optional[bool] = None,
    role: Optional[str] = None,
    page: int = 1,
    page_size: int = 10,
) -> PaginatedUsersResponse:
    """List users with optional search, status/role filtering, and pagination."""
    if role is not None and role not in ALLOWED_REALM_ROLES:
        raise UserServiceError(f"Invalid role filter: {role}", status_code=400)

    query = select(User)
    if search:
        pattern = f"%{search.strip()}%"
        query = query.where(
            or_(
                User.full_name.ilike(pattern),
                User.email.ilike(pattern),
            )
        )
    if is_active is not None:
        query = query.where(User.is_active == is_active)

    query = query.order_by(User.created_at.desc())

    if role is not None:
        get_role_ids_fn = getattr(keycloak_admin, "get_role_member_ids", None)
        role_member_ids = get_role_ids_fn(role) if callable(get_role_ids_fn) else None
        if role_member_ids is not None:
            query = query.where(User.keycloak_user_id.in_(role_member_ids))
        else:
            # Fallback when role-member batch lookup is unavailable (e.g., unit test fakes).
            candidates = db.scalars(query).all()
            matched: list[UserResponse] = []
            for candidate in candidates:
                kc_roles = keycloak_admin.get_user_realm_roles(candidate.keycloak_user_id)
                if role in kc_roles:
                    matched.append(_to_user_response(candidate, kc_roles))
            total = len(matched)
            total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1
            offset = (page - 1) * page_size
            return PaginatedUsersResponse(
                items=matched[offset : offset + page_size],
                total=total,
                page=page,
                page_size=page_size,
                total_pages=total_pages,
            )

    count_query = select(func.count()).select_from(query.subquery())
    total = db.scalar(count_query) or 0
    total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1
    offset = (page - 1) * page_size
    rows = db.scalars(query.offset(offset).limit(page_size)).all()

    items = [
        _to_user_response(
            row,
            keycloak_admin.get_user_realm_roles(row.keycloak_user_id),
        )
        for row in rows
    ]

    return PaginatedUsersResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


def get_user_by_id(db: Session, user_id: uuid.UUID) -> UserResponse:
    """Return a single user's PostgreSQL profile and Keycloak realm roles."""
    user = db.get(User, user_id)
    if user is None:
        raise UserServiceError("User not found.", status_code=404)
    roles = keycloak_admin.get_user_realm_roles(user.keycloak_user_id)
    return _to_user_response(user, roles)


def create_user(
    db: Session,
    payload: UserCreateRequest,
    *,
    actor: User,
) -> UserResponse:
    """Provision a user in Keycloak and synchronize into PostgreSQL."""
    existing = db.scalar(select(User).where(User.email == payload.email))
    if existing is not None:
        raise UserServiceError(
            "A user with this email already exists.",
            status_code=409,
        )

    try:
        kc_user_id = keycloak_admin.create_user(
            full_name=payload.full_name,
            email=payload.email,
            password=payload.password,
            is_active=payload.is_active,
        )
    except KeycloakAdminError as exc:
        raise UserServiceError(str(exc), status_code=exc.status_code) from exc

    try:
        roles = keycloak_admin.set_user_realm_role(kc_user_id, payload.role)
    except KeycloakAdminError as exc:
        keycloak_admin.delete_user(kc_user_id)
        raise UserServiceError(str(exc), status_code=exc.status_code) from exc

    user = User(
        keycloak_user_id=kc_user_id,
        full_name=payload.full_name,
        email=payload.email,
        is_active=payload.is_active,
    )
    db.add(user)
    db.flush()
    db.add(
        ActivityLog(
            user_id=actor.id,
            action="USER_CREATED",
            description=f"Created user {user.email} with role {payload.role}.",
        )
    )
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        keycloak_admin.delete_user(kc_user_id)
        raise UserServiceError(
            "User creation conflicted with an existing email or Keycloak ID.",
            status_code=409,
        ) from exc
    except SQLAlchemyError as exc:
        db.rollback()
        keycloak_admin.delete_user(kc_user_id)
        raise UserServiceError(
            "Failed to persist user in PostgreSQL.",
            status_code=500,
        ) from exc

    db.refresh(user)
    return _to_user_response(user, roles)


def update_user(
    db: Session,
    user_id: uuid.UUID,
    payload: UserUpdateRequest,
    *,
    actor: User,
) -> UserResponse:
    """Update user profile details in Keycloak and PostgreSQL with rollback safety."""
    user = db.get(User, user_id)
    if user is None:
        raise UserServiceError("User not found.", status_code=404)

    if payload.email is not None and payload.email != user.email:
        conflict = db.scalar(
            select(User).where(User.email == payload.email, User.id != user.id)
        )
        if conflict is not None:
            raise UserServiceError(
                "A user with this email already exists.",
                status_code=409,
            )

    previous_full_name = user.full_name
    previous_email = user.email

    try:
        keycloak_admin.update_user_profile(
            user.keycloak_user_id,
            full_name=payload.full_name,
            email=payload.email,
        )
    except KeycloakAdminError as exc:
        raise UserServiceError(str(exc), status_code=exc.status_code) from exc

    if payload.full_name is not None:
        user.full_name = payload.full_name
    if payload.email is not None:
        user.email = payload.email

    db.add(
        ActivityLog(
            user_id=actor.id,
            action="USER_UPDATED",
            description=f"Updated profile for user {user.email}.",
        )
    )

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        try:
            keycloak_admin.update_user_profile(
                user.keycloak_user_id,
                full_name=previous_full_name,
                email=previous_email,
            )
        except KeycloakAdminError:
            pass
        raise UserServiceError(
            "Email update conflicted with an existing user.",
            status_code=409,
        ) from exc
    except SQLAlchemyError as exc:
        db.rollback()
        try:
            keycloak_admin.update_user_profile(
                user.keycloak_user_id,
                full_name=previous_full_name,
                email=previous_email,
            )
        except KeycloakAdminError:
            pass
        raise UserServiceError(
            "Failed to update user in PostgreSQL.",
            status_code=500,
        ) from exc

    db.refresh(user)
    roles = keycloak_admin.get_user_realm_roles(user.keycloak_user_id)
    return _to_user_response(user, roles)


def update_user_role(
    db: Session,
    user_id: uuid.UUID,
    payload: UserRoleUpdateRequest,
    *,
    actor: User,
) -> UserResponse:
    """Assign a Keycloak realm role to a user, blocking self-privilege changes."""
    if user_id == actor.id:
        raise UserServiceError(
            "Administrators cannot modify their own role.",
            status_code=400,
        )

    user = db.get(User, user_id)
    if user is None:
        raise UserServiceError("User not found.", status_code=404)

    try:
        roles = keycloak_admin.set_user_realm_role(
            user.keycloak_user_id,
            payload.role,
        )
    except KeycloakAdminError as exc:
        raise UserServiceError(str(exc), status_code=exc.status_code) from exc

    db.add(
        ActivityLog(
            user_id=actor.id,
            action="USER_ROLE_UPDATED",
            description=f"Assigned role {payload.role} to user {user.email}.",
        )
    )
    db.commit()
    db.refresh(user)
    return _to_user_response(user, roles)


def update_user_status(
    db: Session,
    user_id: uuid.UUID,
    payload: UserStatusUpdateRequest,
    *,
    actor: User,
) -> UserResponse:
    """Activate or deactivate a user in Keycloak and PostgreSQL."""
    if user_id == actor.id and not payload.is_active:
        raise UserServiceError(
            "Administrators cannot deactivate their own account.",
            status_code=400,
        )

    user = db.get(User, user_id)
    if user is None:
        raise UserServiceError("User not found.", status_code=404)

    previous_status = user.is_active

    try:
        keycloak_admin.set_user_enabled(user.keycloak_user_id, payload.is_active)
    except KeycloakAdminError as exc:
        raise UserServiceError(str(exc), status_code=exc.status_code) from exc

    user.is_active = payload.is_active
    action = "USER_ACTIVATED" if payload.is_active else "USER_DEACTIVATED"
    db.add(
        ActivityLog(
            user_id=actor.id,
            action=action,
            description=f"{'Activated' if payload.is_active else 'Deactivated'} user {user.email}.",
        )
    )

    try:
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        try:
            keycloak_admin.set_user_enabled(user.keycloak_user_id, previous_status)
        except KeycloakAdminError:
            pass
        raise UserServiceError(
            "Failed to update user status in PostgreSQL.",
            status_code=500,
        ) from exc

    db.refresh(user)
    roles = keycloak_admin.get_user_realm_roles(user.keycloak_user_id)
    return _to_user_response(user, roles)
