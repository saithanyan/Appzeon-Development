import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.db.database import Base, get_db
from app.models import ActivityLog, User
from main import app

_PRIVATE_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
_PUBLIC_KEY = _PRIVATE_KEY.public_key()


def _sign_token(
    *,
    sub: str = "kc-admin-001",
    email: str = "admin@appzeon.com",
    name: str = "Platform Admin",
    roles: list[str] | None = None,
) -> str:
    now = datetime.now(timezone.utc)
    return jwt.encode(
        {
            "sub": sub,
            "email": email,
            "preferred_username": email,
            "name": name,
            "realm_access": {"roles": roles if roles is not None else ["ADMIN"]},
            "iss": settings.keycloak_issuer,
            "aud": settings.KEYCLOAK_AUDIENCE,
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=15)).timestamp()),
        },
        _PRIVATE_KEY,
        algorithm="RS256",
        headers={"kid": "test-key"},
    )


class FakeKeycloakAdmin:
    """In-memory fake Keycloak Admin client for isolated user-management tests."""

    def __init__(self) -> None:
        self.users: dict[str, dict] = {}
        self.roles: dict[str, list[str]] = {}
        self.deleted_ids: list[str] = []

    def create_user(
        self, *, full_name: str, email: str, password: str, is_active: bool = True
    ) -> str:
        kc_id = f"kc-{uuid.uuid4().hex[:12]}"
        self.users[kc_id] = {
            "full_name": full_name,
            "email": email,
            "enabled": is_active,
        }
        self.roles[kc_id] = []
        return kc_id

    def delete_user(self, keycloak_user_id: str) -> None:
        self.deleted_ids.append(keycloak_user_id)
        self.users.pop(keycloak_user_id, None)
        self.roles.pop(keycloak_user_id, None)

    def update_user_profile(
        self, keycloak_user_id: str, *, full_name=None, email=None
    ) -> None:
        if keycloak_user_id not in self.users:
            self.users[keycloak_user_id] = {}
        if full_name is not None:
            self.users[keycloak_user_id]["full_name"] = full_name
        if email is not None:
            self.users[keycloak_user_id]["email"] = email

    def set_user_enabled(self, keycloak_user_id: str, enabled: bool) -> None:
        self.users.setdefault(keycloak_user_id, {})["enabled"] = enabled

    def get_user_realm_roles(self, keycloak_user_id: str) -> list[str]:
        return list(self.roles.get(keycloak_user_id, ["DEVELOPER"]))

    def set_user_realm_role(self, keycloak_user_id: str, role_name: str) -> list[str]:
        self.roles[keycloak_user_id] = [role_name]
        return [role_name]


@pytest.fixture()
def users_env():
    """Provide isolated DB, mocked JWKS, and FakeKeycloakAdmin."""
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

    fake_jwk = SimpleNamespace(
        get_signing_key_from_jwt=lambda _token: SimpleNamespace(key=_PUBLIC_KEY)
    )
    fake_kc = FakeKeycloakAdmin()

    with (
        patch("app.core.security.get_jwk_client", return_value=fake_jwk),
        patch("app.services.user_service.keycloak_admin", fake_kc),
    ):
        with TestClient(app) as client:
            yield client, TestingSession, fake_kc

    app.dependency_overrides.clear()
    engine.dispose()


def test_unauthorized_user_management_rejected(users_env) -> None:
    client, _, _ = users_env

    # Unauthenticated -> 401
    assert client.get("/api/v1/users").status_code == 401

    # PROJECT_MANAGER -> 403
    pm_headers = {
        "Authorization": f"Bearer {_sign_token(sub='kc-pm', email='pm@appzeon.com', roles=['PROJECT_MANAGER'])}"
    }
    assert client.get("/api/v1/users", headers=pm_headers).status_code == 403

    # DEVELOPER -> 403
    dev_headers = {
        "Authorization": f"Bearer {_sign_token(sub='kc-dev', email='dev@appzeon.com', roles=['DEVELOPER'])}"
    }
    assert (
        client.post(
            "/api/v1/users",
            headers=dev_headers,
            json={
                "full_name": "Blocked User",
                "email": "blocked@appzeon.com",
                "password": "Password123!",
                "role": "DEVELOPER",
            },
        ).status_code
        == 403
    )


def test_create_list_filter_paginate_and_get_user(users_env) -> None:
    client, TestingSession, fake_kc = users_env
    admin_headers = {"Authorization": f"Bearer {_sign_token()}"}

    # Create 3 users with different roles
    u1 = client.post(
        "/api/v1/users",
        headers=admin_headers,
        json={
            "full_name": "Alice Manager",
            "email": "alice@appzeon.com",
            "password": "Password123!",
            "role": "PROJECT_MANAGER",
        },
    )
    assert u1.status_code == 201
    u1_data = u1.json()
    assert u1_data["roles"] == ["PROJECT_MANAGER"]
    assert u1_data["email"] == "alice@appzeon.com"

    u2 = client.post(
        "/api/v1/users",
        headers=admin_headers,
        json={
            "full_name": "Bob Developer",
            "email": "bob@appzeon.com",
            "password": "Password123!",
            "role": "DEVELOPER",
        },
    )
    assert u2.status_code == 201

    # Duplicate email returns 409
    dup = client.post(
        "/api/v1/users",
        headers=admin_headers,
        json={
            "full_name": "Alice Duplicate",
            "email": "alice@appzeon.com",
            "password": "Password123!",
            "role": "DEVELOPER",
        },
    )
    assert dup.status_code == 409

    # Get user details
    detail = client.get(f"/api/v1/users/{u1_data['id']}", headers=admin_headers)
    assert detail.status_code == 200
    assert detail.json()["full_name"] == "Alice Manager"

    # Search by name/email
    search_res = client.get("/api/v1/users?search=bob", headers=admin_headers)
    assert search_res.status_code == 200
    assert search_res.json()["total"] == 1
    assert search_res.json()["items"][0]["email"] == "bob@appzeon.com"

    # Filter by role
    role_res = client.get("/api/v1/users?role=PROJECT_MANAGER", headers=admin_headers)
    assert role_res.status_code == 200
    assert role_res.json()["total"] == 1
    assert role_res.json()["items"][0]["email"] == "alice@appzeon.com"

    # Pagination
    page1 = client.get("/api/v1/users?page=1&page_size=2", headers=admin_headers)
    assert page1.status_code == 200
    assert page1.json()["total"] == 3  # admin + alice + bob
    assert len(page1.json()["items"]) == 2
    assert page1.json()["total_pages"] == 2

    # Activity logs recorded
    with TestingSession() as db:
        logs = db.scalars(
            select(ActivityLog).where(ActivityLog.action == "USER_CREATED")
        ).all()
        assert len(logs) == 2


def test_role_assignment_status_and_self_protection(users_env) -> None:
    client, TestingSession, fake_kc = users_env
    admin_headers = {"Authorization": f"Bearer {_sign_token()}"}

    # Fetch admin's own user ID
    me = client.get("/api/v1/auth/me", headers=admin_headers).json()
    admin_id = me["id"]

    # Create target user
    created = client.post(
        "/api/v1/users",
        headers=admin_headers,
        json={
            "full_name": "Target Dev",
            "email": "target@appzeon.com",
            "password": "Password123!",
            "role": "DEVELOPER",
        },
    ).json()
    target_id = created["id"]

    # Invalid role rejected (422)
    bad_role = client.patch(
        f"/api/v1/users/{target_id}/role",
        headers=admin_headers,
        json={"role": "SUPERUSER"},
    )
    assert bad_role.status_code == 422

    # Valid role assignment updates Keycloak & records ActivityLog
    role_upd = client.patch(
        f"/api/v1/users/{target_id}/role",
        headers=admin_headers,
        json={"role": "PROJECT_MANAGER"},
    )
    assert role_upd.status_code == 200
    assert role_upd.json()["roles"] == ["PROJECT_MANAGER"]

    # Self-role-change rejected (400)
    self_role = client.patch(
        f"/api/v1/users/{admin_id}/role",
        headers=admin_headers,
        json={"role": "DEVELOPER"},
    )
    assert self_role.status_code == 400

    # Deactivate & reactivate target user
    deact = client.patch(
        f"/api/v1/users/{target_id}/status",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert deact.status_code == 200
    assert deact.json()["is_active"] is False
    assert fake_kc.users[created["keycloak_user_id"]]["enabled"] is False

    # Filter by is_active=false
    inactive_list = client.get("/api/v1/users?is_active=false", headers=admin_headers)
    assert inactive_list.json()["total"] == 1

    # Self-deactivation rejected (400)
    self_deact = client.patch(
        f"/api/v1/users/{admin_id}/status",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert self_deact.status_code == 400

    with TestingSession() as db:
        actions = [
            log.action
            for log in db.scalars(select(ActivityLog)).all()
        ]
        assert "USER_ROLE_UPDATED" in actions
        assert "USER_DEACTIVATED" in actions


def test_compensating_rollback_on_create_and_email_update_failure(users_env) -> None:
    client, TestingSession, fake_kc = users_env
    admin_headers = {"Authorization": f"Bearer {_sign_token()}"}

    # 1. Create a valid user first
    created = client.post(
        "/api/v1/users",
        headers=admin_headers,
        json={
            "full_name": "Rollback User",
            "email": "rollback@appzeon.com",
            "password": "Password123!",
            "role": "DEVELOPER",
        },
    ).json()
    kc_id = created["keycloak_user_id"]

    # 2. Simulate DB IntegrityError during email update -> Keycloak must roll back
    with patch(
        "sqlalchemy.orm.Session.commit",
        side_effect=IntegrityError("stmt", "params", Exception("dup")),
    ):
        upd = client.patch(
            f"/api/v1/users/{created['id']}",
            headers=admin_headers,
            json={"email": "new-email@appzeon.com"},
        )
    assert upd.status_code == 409
    assert fake_kc.users[kc_id]["email"] == "rollback@appzeon.com"

    # 3. Simulate DB IntegrityError during user creation -> Keycloak user must be deleted
    with patch(
        "sqlalchemy.orm.Session.commit",
        side_effect=IntegrityError("stmt", "params", Exception("dup")),
    ):
        create_fail = client.post(
            "/api/v1/users",
            headers=admin_headers,
            json={
                "full_name": "Orphan User",
                "email": "orphan@appzeon.com",
                "password": "Password123!",
                "role": "DEVELOPER",
            },
        )
    assert create_fail.status_code == 409
    assert len(fake_kc.deleted_ids) == 1
