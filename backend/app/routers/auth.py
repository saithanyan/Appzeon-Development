from fastapi import APIRouter, Depends

from app.dependencies.auth import AuthenticatedPrincipal
from app.dependencies.permissions import (
    require_admin,
    require_authenticated,
    require_developer,
    require_project_manager,
)
from app.schemas.auth import AuthenticatedUserResponse, RoleCheckResponse

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.get("/me", response_model=AuthenticatedUserResponse)
def get_me(
    principal: AuthenticatedPrincipal = Depends(require_authenticated),
) -> AuthenticatedUserResponse:
    """Return the authenticated user's synchronized profile and Keycloak roles."""
    return AuthenticatedUserResponse(
        id=principal.user.id,
        keycloak_user_id=principal.user.keycloak_user_id,
        full_name=principal.user.full_name,
        email=principal.user.email,
        username=principal.username,
        is_active=principal.user.is_active,
        roles=principal.roles,
    )


@router.get("/admin-check", response_model=RoleCheckResponse)
def admin_check(
    principal: AuthenticatedPrincipal = Depends(require_admin),
) -> RoleCheckResponse:
    """Verify ADMIN role authorization."""
    return RoleCheckResponse(
        status="authorized",
        required_roles=["ADMIN"],
        user_id=principal.user.id,
        roles=principal.roles,
    )


@router.get("/pm-check", response_model=RoleCheckResponse)
def project_manager_check(
    principal: AuthenticatedPrincipal = Depends(require_project_manager),
) -> RoleCheckResponse:
    """Verify PROJECT_MANAGER or ADMIN role authorization."""
    return RoleCheckResponse(
        status="authorized",
        required_roles=["ADMIN", "PROJECT_MANAGER"],
        user_id=principal.user.id,
        roles=principal.roles,
    )


@router.get("/developer-check", response_model=RoleCheckResponse)
def developer_check(
    principal: AuthenticatedPrincipal = Depends(require_developer),
) -> RoleCheckResponse:
    """Verify DEVELOPER or ADMIN role authorization."""
    return RoleCheckResponse(
        status="authorized",
        required_roles=["ADMIN", "DEVELOPER"],
        user_id=principal.user.id,
        roles=principal.roles,
    )
