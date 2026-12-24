from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import patch

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.db.database import Base, get_db
from main import app

_PRIVATE_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
_PUBLIC_KEY = _PRIVATE_KEY.public_key()


def _sign_token(*, sub: str, email: str, name: str, roles: list[str]) -> str:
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


def _headers(sub: str, email: str, name: str, roles: list[str]) -> dict[str, str]:
    return {"Authorization": f"Bearer {_sign_token(sub=sub, email=email, name=name, roles=roles)}"}


@pytest.fixture()
def task_client():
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
            yield client

    app.dependency_overrides.clear()
    engine.dispose()


def test_task_lifecycle_progress_rbac_review_blockers_and_analytics(
    task_client: TestClient,
) -> None:
    admin_h = _headers("kc-adm", "admin@appzeon.com", "Admin", ["ADMIN"])
    pm1_h = _headers("kc-pm1", "pm1@appzeon.com", "PM One", ["PROJECT_MANAGER"])
    pm2_h = _headers("kc-pm2", "pm2@appzeon.com", "PM Two", ["PROJECT_MANAGER"])
    dev1_h = _headers("kc-dev1", "dev1@appzeon.com", "Dev One", ["DEVELOPER"])
    dev2_h = _headers("kc-dev2", "dev2@appzeon.com", "Dev Two", ["DEVELOPER"])

    pm1_id = task_client.get("/api/v1/auth/me", headers=pm1_h).json()["id"]
    pm2_id = task_client.get("/api/v1/auth/me", headers=pm2_h).json()["id"]
    dev1_id = task_client.get("/api/v1/auth/me", headers=dev1_h).json()["id"]
    dev2_id = task_client.get("/api/v1/auth/me", headers=dev2_h).json()["id"]
    task_client.get("/api/v1/auth/me", headers=admin_h)

    p1_id = task_client.post(
        "/api/v1/projects",
        headers=admin_h,
        json={"name": "Project One", "status": "ACTIVE", "project_manager_id": pm1_id},
    ).json()["id"]
    p2_id = task_client.post(
        "/api/v1/projects",
        headers=admin_h,
        json={"name": "Project Two", "status": "ACTIVE", "project_manager_id": pm2_id},
    ).json()["id"]

    task_client.post(
        f"/api/v1/projects/{p1_id}/members",
        headers=pm1_h,
        json={"user_id": dev1_id},
    )
    task_client.post(
        f"/api/v1/projects/{p2_id}/members",
        headers=pm2_h,
        json={"user_id": dev2_id},
    )

    yesterday = (date.today() - timedelta(days=1)).isoformat()
    tomorrow = (date.today() + timedelta(days=2)).isoformat()

    # Create Task 1 (TODO, 0%) assigned to Dev1, overdue
    t1 = task_client.post(
        "/api/v1/tasks",
        headers=pm1_h,
        json={
            "project_id": p1_id,
            "title": "Build Auth UI",
            "description": "Implement login flow",
            "assigned_to": dev1_id,
            "priority": "HIGH",
            "due_date": yesterday,
        },
    )
    assert t1.status_code == 201
    t1_id = t1.json()["id"]
    assert t1.json()["status"] == "TODO"
    assert t1.json()["progress_percentage"] == 0
    assert t1.json()["is_overdue"] is True

    # Create Task 2 in Project 2 assigned to Dev2
    t2_id = task_client.post(
        "/api/v1/tasks",
        headers=pm2_h,
        json={
            "project_id": p2_id,
            "title": "Setup CI",
            "assigned_to": dev2_id,
            "priority": "LOW",
            "due_date": tomorrow,
        },
    ).json()["id"]

    # Invalid transitions rejected: TODO -> DONE, TODO -> IN_REVIEW
    assert (
        task_client.patch(
            f"/api/v1/tasks/{t1_id}/status",
            headers=dev1_h,
            json={"status": "DONE"},
        ).status_code
        == 400
    )
    assert (
        task_client.patch(
            f"/api/v1/tasks/{t1_id}/status",
            headers=dev1_h,
            json={"status": "IN_REVIEW", "progress_percentage": 100},
        ).status_code
        == 400
    )

    # PM and Admin CANNOT directly modify task progress (403)
    assert (
        task_client.patch(
            f"/api/v1/tasks/{t1_id}/status",
            headers=pm1_h,
            json={"status": "IN_PROGRESS", "progress_percentage": 50},
        ).status_code
        == 403
    )
    assert (
        task_client.patch(
            f"/api/v1/tasks/{t1_id}",
            headers=pm1_h,
            json={"progress_percentage": 50},
        ).status_code
        == 403
    )
    assert (
        task_client.patch(
            f"/api/v1/tasks/{t1_id}/status",
            headers=admin_h,
            json={"status": "IN_PROGRESS", "progress_percentage": 50},
        ).status_code
        == 403
    )
    assert (
        task_client.patch(
            f"/api/v1/tasks/{t1_id}",
            headers=admin_h,
            json={"progress_percentage": 50},
        ).status_code
        == 403
    )

    # Dev2 CANNOT update Dev1's task (403)
    assert (
        task_client.patch(
            f"/api/v1/tasks/{t1_id}/status",
            headers=dev2_h,
            json={"status": "IN_PROGRESS", "progress_percentage": 20},
        ).status_code
        == 403
    )

    # Dev1 starts work (TODO -> IN_PROGRESS, 40%)
    res_start = task_client.patch(
        f"/api/v1/tasks/{t1_id}/status",
        headers=dev1_h,
        json={"status": "IN_PROGRESS", "progress_percentage": 40},
    )
    assert res_start.status_code == 200
    assert res_start.json()["status"] == "IN_PROGRESS"
    assert res_start.json()["progress_percentage"] == 40

    # Dev1 cannot jump IN_PROGRESS -> DONE directly (400)
    assert (
        task_client.patch(
            f"/api/v1/tasks/{t1_id}/status",
            headers=dev1_h,
            json={"status": "DONE"},
        ).status_code
        == 400
    )

    # Blocker workflow: Developers cannot mark or resolve blockers (403); PM/Admin only
    assert (
        task_client.patch(
            f"/api/v1/tasks/{t1_id}/status",
            headers=dev1_h,
            json={"status": "BLOCKED", "reason": "Dev should not block"},
        ).status_code
        == 403
    )

    # PM1 marks BLOCKED (requires reason)
    assert (
        task_client.patch(
            f"/api/v1/tasks/{t1_id}/status",
            headers=pm1_h,
            json={"status": "BLOCKED"},
        ).status_code
        == 400
    )
    blocked = task_client.patch(
        f"/api/v1/tasks/{t1_id}/status",
        headers=pm1_h,
        json={"status": "BLOCKED", "reason": "Waiting on API spec"},
    )
    assert blocked.status_code == 200
    assert blocked.json()["status"] == "BLOCKED"

    # Dev1 cannot resolve blocker (403)
    assert (
        task_client.patch(
            f"/api/v1/tasks/{t1_id}/status",
            headers=dev1_h,
            json={"status": "IN_PROGRESS", "reason": "Dev cannot unblock"},
        ).status_code
        == 403
    )

    # PM1 resolves blocker -> IN_PROGRESS
    unblocked = task_client.patch(
        f"/api/v1/tasks/{t1_id}/status",
        headers=pm1_h,
        json={"status": "IN_PROGRESS", "reason": "API spec received"},
    )
    assert unblocked.status_code == 200
    assert unblocked.json()["status"] == "IN_PROGRESS"

    # Dev1 submits for review at 100% (must be 100%, <100% rejected)
    assert (
        task_client.patch(
            f"/api/v1/tasks/{t1_id}/status",
            headers=dev1_h,
            json={"status": "IN_REVIEW", "progress_percentage": 90},
        ).status_code
        == 400
    )
    submitted = task_client.patch(
        f"/api/v1/tasks/{t1_id}/status",
        headers=dev1_h,
        json={"status": "IN_REVIEW", "progress_percentage": 100},
    )
    assert submitted.status_code == 200
    assert submitted.json()["status"] == "IN_REVIEW"
    assert submitted.json()["progress_percentage"] == 100

    # PM1 rejects without comment -> 400
    assert (
        task_client.post(
            f"/api/v1/tasks/{t1_id}/review",
            headers=pm1_h,
            json={"action": "REJECT"},
        ).status_code
        == 400
    )

    # PM1 rejects WITH comment -> returns to IN_PROGRESS (99%)
    rejected = task_client.post(
        f"/api/v1/tasks/{t1_id}/review",
        headers=pm1_h,
        json={"action": "REJECT", "comment": "Please add unit tests."},
    )
    assert rejected.status_code == 200
    assert rejected.json()["status"] == "IN_PROGRESS"
    assert rejected.json()["progress_percentage"] == 99

    # Dev1 re-submits at 100%, PM1 approves -> DONE
    task_client.patch(
        f"/api/v1/tasks/{t1_id}/status",
        headers=dev1_h,
        json={"status": "IN_REVIEW", "progress_percentage": 100},
    )
    approved = task_client.post(
        f"/api/v1/tasks/{t1_id}/review",
        headers=pm1_h,
        json={"action": "APPROVE", "comment": "LGTM"},
    )
    assert approved.status_code == 200
    assert approved.json()["status"] == "DONE"
    assert approved.json()["progress_percentage"] == 100

    # DONE is terminal (cannot transition back to IN_PROGRESS)
    assert (
        task_client.patch(
            f"/api/v1/tasks/{t1_id}/status",
            headers=dev1_h,
            json={"status": "IN_PROGRESS", "progress_percentage": 50},
        ).status_code
        == 400
    )

    # Verify Activity History contains all lifecycle events
    detail = task_client.get(f"/api/v1/tasks/{t1_id}", headers=dev1_h).json()
    actions = [a["action"] for a in detail["activities"]]
    assert "TASK_CREATED" in actions
    assert "TASK_STATUS_CHANGED" in actions
    assert "TASK_BLOCKED" in actions
    assert "TASK_UNBLOCKED" in actions
    assert "TASK_REJECTED" in actions
    assert "TASK_APPROVED" in actions

    # Dashboard Analytics: Task 1 is DONE (100%), Task 2 is TODO (0%)
    # Admin sees both: avg progress = 50.0%, completion rate = 50.0%
    admin_dash = task_client.get("/api/v1/dashboard/summary", headers=admin_h).json()
    assert admin_dash["total_tasks"] == 2
    assert admin_dash["average_task_progress"] == 50.0
    assert admin_dash["completion_percentage"] == 50.0

    # Dev1 sees only Task 1: avg progress = 100.0%, completion rate = 100.0%
    dev1_dash = task_client.get("/api/v1/dashboard/summary", headers=dev1_h).json()
    assert dev1_dash["total_tasks"] == 1
    assert dev1_dash["average_task_progress"] == 100.0
    assert dev1_dash["completion_percentage"] == 100.0

    # Dev2 sees only Task 2: avg progress = 0.0%, completion rate = 0.0%
    dev2_dash = task_client.get("/api/v1/dashboard/summary", headers=dev2_h).json()
    assert dev2_dash["total_tasks"] == 1
    assert dev2_dash["average_task_progress"] == 0.0
    assert dev2_dash["completion_percentage"] == 0.0

    # Paginated Recent Activities endpoint
    act_p1_res = task_client.get(
        "/api/v1/dashboard/activities?page=1&page_size=2", headers=admin_h
    )
    assert act_p1_res.status_code == 200
    act_p1 = act_p1_res.json()
    assert act_p1["page"] == 1
    assert act_p1["page_size"] == 2
    assert act_p1["total"] >= 6
    assert act_p1["total_pages"] >= 3
    assert len(act_p1["items"]) == 2

    act_p2_res = task_client.get(
        "/api/v1/dashboard/activities?page=2&page_size=2", headers=admin_h
    )
    assert act_p2_res.status_code == 200
    act_p2 = act_p2_res.json()
    assert act_p2["page"] == 2
    assert len(act_p2["items"]) == 2
    assert act_p2["items"][0]["id"] != act_p1["items"][0]["id"]

    # Dev2 has no personal activity logs yet
    dev2_acts = task_client.get(
        "/api/v1/dashboard/activities?page=1&page_size=10", headers=dev2_h
    ).json()
    assert dev2_acts["total"] == 0
    assert dev2_acts["total_pages"] == 1
    assert dev2_acts["items"] == []

    # Direct status update via PATCH /api/v1/tasks/{task_id} must be rejected (400)
    assert (
        task_client.patch(
            f"/api/v1/tasks/{t2_id}",
            headers=pm2_h,
            json={"status": "IN_PROGRESS"},
        ).status_code
        == 400
    )
    assert (
        task_client.patch(
            f"/api/v1/tasks/{t2_id}",
            headers=pm2_h,
            json={"status": "BLOCKED"},
        ).status_code
        == 400
    )

    # PM Dashboard Isolation: PM1 sees only Project 1, PM2 sees only Project 2
    pm1_dash = task_client.get("/api/v1/dashboard/summary", headers=pm1_h).json()
    assert pm1_dash["total_projects"] == 1
    assert pm1_dash["total_tasks"] == 1
    assert pm1_dash["average_task_progress"] == 100.0
    assert pm1_dash["completion_percentage"] == 100.0

    pm2_dash = task_client.get("/api/v1/dashboard/summary", headers=pm2_h).json()
    assert pm2_dash["total_projects"] == 1
    assert pm2_dash["total_tasks"] == 1
    assert pm2_dash["average_task_progress"] == 0.0
    assert pm2_dash["completion_percentage"] == 0.0

    pm1_acts = task_client.get(
        "/api/v1/dashboard/activities?page=1&page_size=50", headers=pm1_h
    ).json()
    pm2_acts = task_client.get(
        "/api/v1/dashboard/activities?page=1&page_size=50", headers=pm2_h
    ).json()
    assert pm1_acts["total"] >= 1
    assert pm2_acts["total"] >= 1
    assert all(a["project_id"] == p1_id for a in pm1_acts["items"])
    assert all(a["project_id"] == p2_id for a in pm2_acts["items"])
