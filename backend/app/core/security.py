"""Keycloak JWT verification using OIDC JWKS."""

from dataclasses import dataclass
from functools import lru_cache
from typing import List, Optional

import jwt
from jwt import PyJWKClient, PyJWTError

from app.core.config import settings


class TokenValidationError(Exception):
    """Raised when a bearer JWT fails signature, issuer, audience, or expiry checks."""


@dataclass(frozen=True)
class TokenClaims:
    """Validated identity claims extracted from a Keycloak access token."""

    sub: str
    email: Optional[str]
    preferred_username: Optional[str]
    name: Optional[str]
    roles: List[str]


@lru_cache(maxsize=4)
def get_jwk_client(jwks_url: str) -> PyJWKClient:
    """Return a cached PyJWKClient instance for the configured JWKS URL."""
    return PyJWKClient(jwks_url, cache_keys=True)


def verify_keycloak_token(token: str) -> TokenClaims:
    """Verify a Keycloak RS256 JWT access token and extract identity claims."""
    if not token or not token.strip():
        raise TokenValidationError("Missing bearer token.")

    try:
        jwk_client = get_jwk_client(settings.keycloak_jwks_url)
        signing_key = jwk_client.get_signing_key_from_jwt(token)
        payload = jwt.decode(
            token,
            signing_key.key,
            algorithms=["RS256"],
            audience=settings.KEYCLOAK_AUDIENCE,
            issuer=settings.keycloak_issuer,
            options={
                "require": ["exp", "iat", "sub"],
                "verify_signature": True,
                "verify_exp": True,
                "verify_iss": True,
                "verify_aud": True,
            },
        )
    except PyJWTError as exc:
        raise TokenValidationError(f"Invalid or expired token: {exc}") from exc
    except Exception as exc:
        raise TokenValidationError(f"Token verification failed: {exc}") from exc

    sub = payload.get("sub")
    if not sub or not isinstance(sub, str):
        raise TokenValidationError("Token missing valid subject claim.")

    realm_access = payload.get("realm_access") or {}
    raw_roles = realm_access.get("roles") if isinstance(realm_access, dict) else []
    roles = [str(role) for role in raw_roles] if isinstance(raw_roles, list) else []

    return TokenClaims(
        sub=sub,
        email=payload.get("email"),
        preferred_username=payload.get("preferred_username"),
        name=payload.get("name"),
        roles=roles,
    )
