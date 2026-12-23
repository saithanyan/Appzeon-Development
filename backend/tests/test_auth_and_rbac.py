from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import patch

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.db.database import Base, get_db
from app.models.user import User
from main import app

# Generate a real RSA keypair for RS256 JWT verification tests
_PRIVATE_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
_PUBLIC_KEY = _PRIVATE_KEY.public_key()


def _sign_test_jwt(
    *,
    sub: str = "kc-user-123",
    email: str = "user@appzeon.com",
    preferred_username: str = "testuser",
    name: str = "Test User",
    roles: list[str] | None = None,
    exp_delta: timedelta = timedelta(minutes=10),
    issuer: str | None = None,
    audience: str | None = None,
    private_key=None,
) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": sub,
        "email": email,
        "preferred_username": preferred_username,
        "name": name,
        "realm_access": {"roles": roles if roles is not None else ["DEVELOPER"]},
        "iss": issuer or settings.keycloak_issuer,
        "aud": audience or settings.KEYCLOAK_AUDIENCE,
        "iat": int(now.timestamp()),
        "exp": int((now + exp_delta).timestamp()),
    }
    return jwt.encode(
        payload,
        private_key or _PRIVATE_KEY,
        algorithm="RS256",
        headers={"kid": "test-key-1"},
    )


@pytest.fixture()
def auth_client():
    """Provide a TestClient backed by an isolated in-memory SQLite database and test JWKS key."""
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(bind=engine, autocommit=False, autoflush=False)

    def _override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_get_db

    fake_jwk_client = SimpleNamespace(
        get_signing_key_from_jwt=lambda _token: SimpleNamespace(key=_PUBLIC_KEY)
    )

    with patch("app.core.security.get_jwk_client", return_value=fake_jwk_client):
        with TestClient(app) as client:
            yield client, TestingSession

    app.dependency_overrides.clear()
    engine.dispose()


def test_missing_token_rejected(auth_client) -> None:
    client, _ = auth_client
    response = client.get("/api/v1/auth/me")
    assert response.status_code == 401


def test_invalid_malformed_token_rejected(auth_client) -> None:
    client, _ = auth_client
    response = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": "Bearer not-a-valid-jwt"},
    )
    assert response.status_code == 401


def test_wrong_signature_rejected(auth_client) -> None:
    client, _ = auth_client
    other_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    token = _sign_test_jwt(private_key=other_key)
    response = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert response.status_code == 401


def test_wrong_issuer_and_audience_rejected(auth_client) -> None:
    client, _ = auth_client
    bad_iss = _sign_test_jwt(issuer="https://evil.example.com/realms/fake")
    assert (
        client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {bad_iss}"}).status_code
        == 401
    )

    bad_aud = _sign_test_jwt(audience="wrong-audience")
    assert (
        client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {bad_aud}"}).status_code
        == 401
    )


def test_expired_token_rejected(auth_client) -> None:
    client, _ = auth_client
    expired_token = _sign_test_jwt(exp_delta=timedelta(minutes=-5))
    response = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {expired_token}"},
    )
    assert response.status_code == 401


def test_valid_jwt_and_user_profile_synchronization(auth_client) -> None:
    client, TestingSession = auth_client

    token_v1 = _sign_test_jwt(
        sub="kc-sync-001",
        email="dev1@appzeon.com",
        preferred_username="dev1",
        name="Dev One",
        roles=["DEVELOPER"],
    )
    res1 = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token_v1}"},
    )
    assert res1.status_code == 200
    data1 = res1.json()
    assert data1["keycloak_user_id"] == "kc-sync-001"
    assert data1["full_name"] == "Dev One"
    assert data1["email"] == "dev1@appzeon.com"
    assert data1["roles"] == ["DEVELOPER"]

    # Second call with updated name & email must update existing user without duplication
    token_v2 = _sign_test_jwt(
        sub="kc-sync-001",
        email="dev1.updated@appzeon.com",
        preferred_username="dev1",
        name="Dev One Updated",
        roles=["DEVELOPER"],
    )
    res2 = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token_v2}"},
    )
    assert res2.status_code == 200
    data2 = res2.json()
    assert data2["id"] == data1["id"]
    assert data2["full_name"] == "Dev One Updated"
    assert data2["email"] == "dev1.updated@appzeon.com"

    with TestingSession() as db:
        users = db.scalars(select(User).where(User.keycloak_user_id == "kc-sync-001")).all()
        assert len(users) == 1

        # Deactivated user must be denied (403)
        users[0].is_active = False
        db.commit()

    res3 = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token_v2}"},
    )
    assert res3.status_code == 403


def test_admin_authorization(auth_client) -> None:
    client, _ = auth_client
    token = _sign_test_jwt(sub="kc-admin", roles=["ADMIN"])
    headers = {"Authorization": f"Bearer {token}"}

    assert client.get("/api/v1/auth/admin-check", headers=headers).status_code == 200
    assert client.get("/api/v1/auth/pm-check", headers=headers).status_code == 200
    assert client.get("/api/v1/auth/developer-check", headers=headers).status_code == 200


def test_project_manager_authorization(auth_client) -> None:
    client, _ = auth_client
    token = _sign_test_jwt(sub="kc-pm", roles=["PROJECT_MANAGER"])
    headers = {"Authorization": f"Bearer {token}"}

    assert client.get("/api/v1/auth/pm-check", headers=headers).status_code == 200
    assert client.get("/api/v1/auth/admin-check", headers=headers).status_code == 403
    assert client.get("/api/v1/auth/developer-check", headers=headers).status_code == 403


def test_developer_authorization_and_unauthorized_role(auth_client) -> None:
    client, _ = auth_client
    dev_token = _sign_test_jwt(sub="kc-dev", roles=["DEVELOPER"])
    dev_headers = {"Authorization": f"Bearer {dev_token}"}

    assert client.get("/api/v1/auth/developer-check", headers=dev_headers).status_code == 200
    assert client.get("/api/v1/auth/admin-check", headers=dev_headers).status_code == 403
    assert client.get("/api/v1/auth/pm-check", headers=dev_headers).status_code == 403

    no_role_token = _sign_test_jwt(
        sub="kc-guest",
        email="guest@appzeon.com",
        roles=[],
    )
    no_role_headers = {"Authorization": f"Bearer {no_role_token}"}
    assert client.get("/api/v1/auth/developer-check", headers=no_role_headers).status_code == 403


def test_email_synchronization_conflict_returns_409_and_preserves_existing_user(
    auth_client,
) -> None:
    client, TestingSession = auth_client

    # Original Keycloak user registers email
    token_original = _sign_test_jwt(
        sub="kc-original-sub",
        email="shared@appzeon.com",
        name="Original User",
        roles=["DEVELOPER"],
    )
    res1 = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token_original}"},
    )
    assert res1.status_code == 200
    original_id = res1.json()["id"]

    # New Keycloak user (different sub) with the same email must be rejected with 409
    token_conflict = _sign_test_jwt(
        sub="kc-new-sub",
        email="shared@appzeon.com",
        name="New User",
        roles=["DEVELOPER"],
    )
    res2 = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token_conflict}"},
    )
    assert res2.status_code == 409

    # Verify transaction rolled back cleanly and original user is untouched
    with TestingSession() as db:
        users = db.scalars(select(User).where(User.email == "shared@appzeon.com")).all()
        assert len(users) == 1
        assert str(users[0].id) == original_id
        assert users[0].keycloak_user_id == "kc-original-sub"
        assert users[0].full_name == "Original User"
