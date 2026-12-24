from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import patch

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.db.database import Base, get_db
from app.models import ActivityLog
from main import app

_PRIVATE_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
_PUBLIC_KEY = _PRIVATE_KEY.public_key()


def _sign_token(
    *,
    sub: str,
    email: str,
    name: str,
    roles: list[str],
) -> str:
    now = datetime.now(timezone.utc)
    return jwt.encode(
        {
            "sub": sub,
            "email": email,
            "preferred_username": email,
            "name": name,
            "realm_access": {"roles": roles},
            "iss": settings.keycloak_issuer,
            "aud": settings.KEYCLOAK_AUDIENCE,
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=15)).timestamp()),
        },
        _PRIVATE_KEY,
        algorithm="RS256",
        headers={"kid": "test-key"},
    )


@pytest.fixture()
def project_client():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    @event.listens_for(engine, "connect")
    def _enable_fks(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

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

    with patch("app.core.security.get_jwk_client", return_value=fake_jwk):
        with TestClient(app) as client:
            yield client, TestingSession

    app.dependency_overrides.clear()
    engine.dispose()


def _auth_headers(sub: str, email: str, name: str, roles: list[str]) -> dict[str, str]:
    return {"Authorization": f"Bearer {_sign_token(sub=sub, email=email, name=name, roles=roles)}"}


def test_project_crud_role_scoping_and_team_membership(project_client) -> None:
    client, TestingSession = project_client

    admin_h = _auth_headers("kc-adm", "admin@appzeon.com", "Admin", ["ADMIN"])
    pm1_h = _auth_headers("kc-pm1", "pm1@appzeon.com", "PM One", ["PROJECT_MANAGER"])
    pm2_h = _auth_headers("kc-pm2", "pm2@appzeon.com", "PM Two", ["PROJECT_MANAGER"])
    dev1_h = _auth_headers("kc-dev1", "dev1@appzeon.com", "Dev One", ["DEVELOPER"])
    dev2_h = _auth_headers("kc-dev2", "dev2@appzeon.com", "Dev Two", ["DEVELOPER"])

    # Sync users into DB via /me
    pm1_id = client.get("/api/v1/auth/me", headers=pm1_h).json()["id"]
    pm2_id = client.get("/api/v1/auth/me", headers=pm2_h).json()["id"]
    dev1_id = client.get("/api/v1/auth/me", headers=dev1_h).json()["id"]
    dev2_id = client.get("/api/v1/auth/me", headers=dev2_h).json()["id"]
    client.get("/api/v1/auth/me", headers=admin_h)

    # PM and Developer cannot create projects (403)
    assert (
        client.post(
            "/api/v1/projects",
            headers=pm1_h,
            json={"name": "Unauthorized Project"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/projects",
            headers=dev1_h,
            json={"name": "Unauthorized Project"},
        ).status_code
        == 403
    )

    # Invalid date range rejected (400)
    assert (
        client.post(
            "/api/v1/projects",
            headers=admin_h,
            json={
                "name": "Bad Dates",
                "start_date": "2026-05-10",
                "end_date": "2026-05-01",
            },
        ).status_code
        == 400
    )

    # Admin creates Project Alpha assigned to PM1, and Project Beta assigned to PM2
    p1_res = client.post(
        "/api/v1/projects",
        headers=admin_h,
        json={
            "name": "Project Alpha",
            "description": "Core platform",
            "status": "ACTIVE",
            "start_date": "2026-01-01",
            "end_date": "2026-06-30",
            "project_manager_id": pm1_id,
        },
    )
    assert p1_res.status_code == 201
    p1_id = p1_res.json()["id"]

    p2_res = client.post(
        "/api/v1/projects",
        headers=admin_h,
        json={
            "name": "Project Beta",
            "status": "PLANNED",
            "project_manager_id": pm2_id,
        },
    )
    assert p2_res.status_code == 201
    p2_id = p2_res.json()["id"]

    # PM1 adds Dev1 to Project Alpha
    add_res = client.post(
        f"/api/v1/projects/{p1_id}/members",
        headers=pm1_h,
        json={"user_id": dev1_id},
    )
    assert add_res.status_code == 201
    assert len(add_res.json()["members"]) == 1

    # Duplicate member returns 409
    dup_res = client.post(
        f"/api/v1/projects/{p1_id}/members",
        headers=pm1_h,
        json={"user_id": dev1_id},
    )
    assert dup_res.status_code == 409

    # Dev1 cannot add Dev2 (403); PM2 cannot add Dev2 to Project Alpha (403)
    assert (
        client.post(
            f"/api/v1/projects/{p1_id}/members",
            headers=dev1_h,
            json={"user_id": dev2_id},
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/projects/{p1_id}/members",
            headers=pm2_h,
            json={"user_id": dev2_id},
        ).status_code
        == 403
    )

    # Role-scoped listing
    assert client.get("/api/v1/projects", headers=admin_h).json()["total"] == 2
    assert client.get("/api/v1/projects", headers=pm1_h).json()["total"] == 1
    assert client.get("/api/v1/projects", headers=dev1_h).json()["total"] == 1
    assert client.get("/api/v1/projects", headers=dev2_h).json()["total"] == 0

    # Search & status filter
    assert (
        client.get("/api/v1/projects?search=Alpha&status=ACTIVE", headers=admin_h).json()[
            "total"
        ]
        == 1
    )

    # Cross-project detail access blocked (403)
    assert client.get(f"/api/v1/projects/{p1_id}", headers=dev2_h).status_code == 403
    assert client.get(f"/api/v1/projects/{p1_id}", headers=dev1_h).status_code == 200

    # PM1 can update Project Alpha status, but cannot reassign project_manager_id (403)
    assert (
        client.patch(
            f"/api/v1/projects/{p1_id}",
            headers=pm1_h,
            json={"status": "ON_HOLD"},
        ).status_code
        == 200
    )
    assert (
        client.patch(
            f"/api/v1/projects/{p1_id}",
            headers=pm1_h,
            json={"project_manager_id": pm2_id},
        ).status_code
        == 403
    )

    # Create an open task and a DONE task for Dev1 before removing Dev1 from Project Alpha
    open_task_res = client.post(
        "/api/v1/tasks",
        headers=pm1_h,
        json={
            "project_id": p1_id,
            "title": "Open Task Before Removal",
            "assigned_to": dev1_id,
        },
    )
    assert open_task_res.status_code == 201
    open_task_id = open_task_res.json()["id"]

    done_task_res = client.post(
        "/api/v1/tasks",
        headers=pm1_h,
        json={
            "project_id": p1_id,
            "title": "Done Task Before Removal",
            "assigned_to": dev1_id,
        },
    )
    assert done_task_res.status_code == 201
    done_task_id = done_task_res.json()["id"]
    client.patch(
        f"/api/v1/tasks/{done_task_id}/status",
        headers=dev1_h,
        json={"status": "IN_PROGRESS", "progress_percentage": 50},
    )
    client.patch(
        f"/api/v1/tasks/{done_task_id}/status",
        headers=dev1_h,
        json={"status": "IN_REVIEW", "progress_percentage": 100},
    )
    assert (
        client.post(
            f"/api/v1/tasks/{done_task_id}/review",
            headers=pm1_h,
            json={"action": "APPROVE"},
        ).status_code
        == 200
    )

    # PM1 removes Dev1 from Project Alpha -> Dev1 no longer sees Project Alpha,
    # open task is unassigned, DONE task history is preserved
    rm_res = client.delete(
        f"/api/v1/projects/{p1_id}/members/{dev1_id}",
        headers=pm1_h,
    )
    assert rm_res.status_code == 200
    assert len(rm_res.json()["members"]) == 0
    assert client.get(f"/api/v1/projects/{p1_id}", headers=dev1_h).status_code == 403

    open_after = client.get(f"/api/v1/tasks/{open_task_id}", headers=pm1_h).json()
    assert open_after["assigned_to"] is None
    assert any(a["action"] == "TASK_ASSIGNED" for a in open_after["activities"])

    done_after = client.get(f"/api/v1/tasks/{done_task_id}", headers=pm1_h).json()
    assert done_after["assigned_to"] == dev1_id

    # Only Admin can delete projects
    assert client.delete(f"/api/v1/projects/{p2_id}", headers=pm2_h).status_code == 403
    assert client.delete(f"/api/v1/projects/{p2_id}", headers=admin_h).status_code == 204
    assert client.get(f"/api/v1/projects/{p2_id}", headers=admin_h).status_code == 404

    with TestingSession() as db:
        actions = [a.action for a in db.scalars(select(ActivityLog)).all()]
        assert "PROJECT_CREATED" in actions
        assert "PROJECT_MEMBER_ADDED" in actions
        assert "PROJECT_UPDATED" in actions
        assert "PROJECT_MEMBER_REMOVED" in actions
        assert "PROJECT_DELETED" in actions
