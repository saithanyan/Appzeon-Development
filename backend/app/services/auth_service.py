"""Authentication user synchronization service."""

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import TokenClaims
from app.models.user import User


class InactiveUserError(Exception):
    """Raised when a synchronized APPZEON user account is deactivated."""


class IdentityConflictError(Exception):
    """Raised when a Keycloak identity conflicts with an existing user email."""


def sync_user_from_claims(db: Session, claims: TokenClaims) -> User:
    """Create or update an APPZEON user profile from verified Keycloak claims."""
    resolved_email = claims.email or f"{claims.sub}@keycloak.local"
    resolved_name = (
        claims.name
        or claims.preferred_username
        or claims.email
        or claims.sub
    )

    user = db.scalar(
        select(User).where(User.keycloak_user_id == claims.sub)
    )

    if user is None:
        existing_by_email = db.scalar(
            select(User).where(User.email == resolved_email)
        )
        if existing_by_email is not None:
            raise IdentityConflictError(
                "An account with this email is already linked to a different Keycloak identity."
            )

        user = User(
            keycloak_user_id=claims.sub,
            full_name=resolved_name,
            email=resolved_email,
            is_active=True,
        )
        db.add(user)
        try:
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            raise IdentityConflictError(
                "Unable to create user profile due to an identity or email conflict."
            ) from exc
        db.refresh(user)
    else:
        if not user.is_active:
            raise InactiveUserError("User account is deactivated.")

        changed = False
        if user.full_name != resolved_name:
            user.full_name = resolved_name
            changed = True
        if claims.email and user.email != claims.email:
            conflicting = db.scalar(
                select(User).where(
                    User.email == claims.email,
                    User.id != user.id,
                )
            )
            if conflicting is not None:
                raise IdentityConflictError(
                    "Target email is already associated with another user account."
                )
            user.email = claims.email
            changed = True

        if changed:
            try:
                db.commit()
            except IntegrityError as exc:
                db.rollback()
                raise IdentityConflictError(
                    "Unable to update user profile due to an email conflict."
                ) from exc
            db.refresh(user)

    return user
