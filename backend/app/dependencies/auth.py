"""FastAPI authentication dependencies."""

from dataclasses import dataclass
from typing import List, Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.security import TokenClaims, TokenValidationError, verify_keycloak_token
from app.db.database import get_db
from app.models.user import User
from app.services.auth_service import (
    IdentityConflictError,
    InactiveUserError,
    sync_user_from_claims,
)

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthenticatedPrincipal:
    """Authenticated APPZEON user combined with Keycloak token claims and roles."""

    user: User
    username: Optional[str]
    roles: List[str]


def get_token_claims(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
) -> TokenClaims:
    """Extract and verify the Bearer JWT from the Authorization header."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials were not provided.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        return verify_keycloak_token(credentials.credentials)
    except TokenValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(exc),
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc


def get_current_principal(
    claims: TokenClaims = Depends(get_token_claims),
    db: Session = Depends(get_db),
) -> AuthenticatedPrincipal:
    """Synchronize the Keycloak user into PostgreSQL and return the principal."""
    try:
        user = sync_user_from_claims(db, claims)
    except InactiveUserError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(exc),
        ) from exc
    except IdentityConflictError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc

    return AuthenticatedPrincipal(
        user=user,
        username=claims.preferred_username,
        roles=claims.roles,
    )


def get_current_user(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> User:
    """Return the synchronized SQLAlchemy User for the authenticated request."""
    return principal.user
