import uuid

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from app.db.database import Base
from app.dependencies.auth import AuthenticatedPrincipal
from app.dependencies.permissions import (
    authorize_project_access,
    authorize_task_access,
)
from app.models import User
from app.services.domain_service import (
    add_project_member,
    create_project,
    create_task,
)


@pytest.fixture()
def db_session() -> Session:
    """Provide an isolated in-memory SQLite session with FK enforcement."""
    engine = create_engine("sqlite:///:memory:")

    @event.listens_for(engine, "connect")
    def _enable_fks(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    session = TestingSession()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


def _create_user(db: Session, role_label: str) -> User:
    uid = uuid.uuid4().hex[:8]
    user = User(
        keycloak_user_id=f"kc-{role_label}-{uid}",
        full_name=f"{role_label} User",
        email=f"{role_label}-{uid}@appzeon.com",
    )
    db.add(user)
    db.flush()
    return user


def _principal(user: User, roles: list[str]) -> AuthenticatedPrincipal:
    return AuthenticatedPrincipal(user=user, username=user.email, roles=roles)


def test_project_ownership_and_membership_authorization(db_session: Session) -> None:
    admin = _create_user(db_session, "admin")
    pm_owner = _create_user(db_session, "pm1")
    pm_other = _create_user(db_session, "pm2")
    dev_member = _create_user(db_session, "dev1")
    dev_outsider = _create_user(db_session, "dev2")

    project = create_project(
        db_session,
        name="Alpha Project",
        created_by=admin.id,
        project_manager_id=pm_owner.id,
    )
    add_project_member(db_session, project.id, dev_member.id)
    db_session.commit()

    # ADMIN accesses and manages any project
    assert (
        authorize_project_access(
            project.id, _principal(admin, ["ADMIN"]), db_session, require_manage=True
        ).id
        == project.id
    )

    # Assigned PM accesses and manages own project
    assert (
        authorize_project_access(
            project.id,
            _principal(pm_owner, ["PROJECT_MANAGER"]),
            db_session,
            require_manage=True,
        ).id
        == project.id
    )

    # Unassigned PM is rejected (403)
    with pytest.raises(HTTPException) as exc_pm:
        authorize_project_access(
            project.id,
            _principal(pm_other, ["PROJECT_MANAGER"]),
            db_session,
            require_manage=False,
        )
    assert exc_pm.value.status_code == 403

    # Member Developer can access, but cannot manage
    assert (
        authorize_project_access(
            project.id,
            _principal(dev_member, ["DEVELOPER"]),
            db_session,
            require_manage=False,
        ).id
        == project.id
    )
    with pytest.raises(HTTPException) as exc_dev_mgr:
        authorize_project_access(
            project.id,
            _principal(dev_member, ["DEVELOPER"]),
            db_session,
            require_manage=True,
        )
    assert exc_dev_mgr.value.status_code == 403

    # Non-member Developer is rejected (403)
    with pytest.raises(HTTPException) as exc_dev_out:
        authorize_project_access(
            project.id,
            _principal(dev_outsider, ["DEVELOPER"]),
            db_session,
            require_manage=False,
        )
    assert exc_dev_out.value.status_code == 403

    # Nonexistent project returns 404
    with pytest.raises(HTTPException) as exc_404:
        authorize_project_access(
            uuid.uuid4(), _principal(admin, ["ADMIN"]), db_session
        )
    assert exc_404.value.status_code == 404


def test_task_authorization_and_cross_project_idor_rejection(db_session: Session) -> None:
    admin = _create_user(db_session, "admin")
    pm_a = _create_user(db_session, "pma")
    pm_b = _create_user(db_session, "pmb")
    dev_assigned = _create_user(db_session, "deva")
    dev_other_member = _create_user(db_session, "devb")

    project_a = create_project(
        db_session,
        name="Project A",
        created_by=admin.id,
        project_manager_id=pm_a.id,
    )
    project_b = create_project(
        db_session,
        name="Project B",
        created_by=admin.id,
        project_manager_id=pm_b.id,
    )
    add_project_member(db_session, project_a.id, dev_assigned.id)
    add_project_member(db_session, project_a.id, dev_other_member.id)

    task_a = create_task(
        db_session,
        project_id=project_a.id,
        title="Task A1",
        created_by=pm_a.id,
        assigned_to=dev_assigned.id,
    )
    db_session.commit()

    # ADMIN has full access
    assert (
        authorize_task_access(
            task_a.id, _principal(admin, ["ADMIN"]), db_session, require_manage=True
        ).id
        == task_a.id
    )

    # Assigned PM of Project A can manage Task A1
    assert (
        authorize_task_access(
            task_a.id,
            _principal(pm_a, ["PROJECT_MANAGER"]),
            db_session,
            require_manage=True,
        ).id
        == task_a.id
    )

    # PM of Project B cannot access Task A1 (cross-project IDOR -> 403)
    with pytest.raises(HTTPException) as exc_pmb:
        authorize_task_access(
            task_a.id,
            _principal(pm_b, ["PROJECT_MANAGER"]),
            db_session,
            require_manage=False,
        )
    assert exc_pmb.value.status_code == 403

    # Assigned member Developer can access Task A1, but cannot manage/reassign it
    assert (
        authorize_task_access(
            task_a.id,
            _principal(dev_assigned, ["DEVELOPER"]),
            db_session,
            require_manage=False,
        ).id
        == task_a.id
    )
    with pytest.raises(HTTPException) as exc_dev_mgr:
        authorize_task_access(
            task_a.id,
            _principal(dev_assigned, ["DEVELOPER"]),
            db_session,
            require_manage=True,
        )
    assert exc_dev_mgr.value.status_code == 403

    # Another Developer in the same project who is NOT assigned to Task A1 is rejected (403)
    with pytest.raises(HTTPException) as exc_dev_other:
        authorize_task_access(
            task_a.id,
            _principal(dev_other_member, ["DEVELOPER"]),
            db_session,
            require_manage=False,
        )
    assert exc_dev_other.value.status_code == 403

    # Nonexistent task returns 404
    with pytest.raises(HTTPException) as exc_404:
        authorize_task_access(
            uuid.uuid4(), _principal(admin, ["ADMIN"]), db_session
        )
    assert exc_404.value.status_code == 404
