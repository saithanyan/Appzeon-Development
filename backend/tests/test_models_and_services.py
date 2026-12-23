import uuid

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from app.db.database import Base
from app.models import (
    ActivityLog,
    Comment,
    Project,
    ProjectMember,
    Task,
    User,
)
from app.services.domain_service import (
    DomainValidationError,
    add_comment,
    add_project_member,
    create_project,
    create_task,
    deactivate_user,
    record_activity,
)


@pytest.fixture()
def db_session() -> Session:
    """Provide an isolated in-memory SQLite database session with FK enforcement."""
    engine = create_engine("sqlite:///:memory:")

    @event.listens_for(engine, "connect")
    def _enable_sqlite_fks(dbapi_connection, _connection_record):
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


def _make_user(
    db: Session,
    *,
    sub: str | None = None,
    email: str | None = None,
    full_name: str = "Test User",
) -> User:
    uid = uuid.uuid4().hex[:8]
    user = User(
        keycloak_user_id=sub or f"kc-{uid}",
        full_name=full_name,
        email=email or f"user-{uid}@example.com",
    )
    db.add(user)
    db.flush()
    return user


def test_user_profile_creation_and_unique_constraints(db_session: Session) -> None:
    user = _make_user(db_session, sub="sub-001", email="alice@example.com")
    db_session.commit()
    assert user.id is not None
    assert user.is_active is True

    # Duplicate keycloak_user_id must fail
    dup_sub = User(
        keycloak_user_id="sub-001",
        full_name="Duplicate Sub",
        email="alice2@example.com",
    )
    db_session.add(dup_sub)
    with pytest.raises(IntegrityError):
        db_session.flush()
    db_session.rollback()

    # Duplicate email must fail
    dup_email = User(
        keycloak_user_id="sub-002",
        full_name="Duplicate Email",
        email="alice@example.com",
    )
    db_session.add(dup_email)
    with pytest.raises(IntegrityError):
        db_session.flush()
    db_session.rollback()


def test_user_deactivation_preserves_record(db_session: Session) -> None:
    user = _make_user(db_session)
    deactivated = deactivate_user(db_session, user.id)
    assert deactivated.is_active is False


def test_project_creation_and_manager_relationship(db_session: Session) -> None:
    admin = _make_user(db_session, full_name="Admin User")
    pm = _make_user(db_session, full_name="PM User")

    project = create_project(
        db_session,
        name="APPZEON Core",
        created_by=admin.id,
        project_manager_id=pm.id,
        status="ACTIVE",
    )
    assert project.creator.id == admin.id
    assert project.project_manager is not None
    assert project.project_manager.id == pm.id


def test_project_membership_and_duplicate_prevention(db_session: Session) -> None:
    admin = _make_user(db_session)
    dev = _make_user(db_session)
    project = create_project(db_session, name="API Platform", created_by=admin.id)

    membership = add_project_member(db_session, project.id, dev.id)
    assert membership.project_id == project.id
    assert membership.user_id == dev.id

    with pytest.raises(DomainValidationError, match="already a member"):
        add_project_member(db_session, project.id, dev.id)


def test_task_assignment_requires_project_membership(db_session: Session) -> None:
    admin = _make_user(db_session)
    dev = _make_user(db_session)
    project = create_project(db_session, name="Auth Service", created_by=admin.id)

    # Assigning a non-member must fail
    with pytest.raises(DomainValidationError, match="member of the project"):
        create_task(
            db_session,
            project_id=project.id,
            title="Implement OIDC",
            created_by=admin.id,
            assigned_to=dev.id,
        )

    # After adding membership, task assignment succeeds
    add_project_member(db_session, project.id, dev.id)
    task = create_task(
        db_session,
        project_id=project.id,
        title="Implement OIDC",
        created_by=admin.id,
        assigned_to=dev.id,
        priority="HIGH",
        status="IN_PROGRESS",
        progress_percentage=40,
    )
    assert task.assignee is not None
    assert task.assignee.id == dev.id
    assert task.progress_percentage == 40


def test_task_progress_and_status_validation(db_session: Session) -> None:
    admin = _make_user(db_session)
    project = create_project(db_session, name="Validation Project", created_by=admin.id)

    with pytest.raises(DomainValidationError, match="progress_percentage"):
        create_task(
            db_session,
            project_id=project.id,
            title="Invalid Progress",
            created_by=admin.id,
            progress_percentage=150,
        )

    with pytest.raises(DomainValidationError, match="Invalid task status"):
        create_task(
            db_session,
            project_id=project.id,
            title="Invalid Status",
            created_by=admin.id,
            status="UNKNOWN",
        )

    # DB-level check constraint enforcement
    bad_task = Task(
        project_id=project.id,
        title="DB Check",
        created_by=admin.id,
        progress_percentage=101,
    )
    db_session.add(bad_task)
    with pytest.raises(IntegrityError):
        db_session.flush()
    db_session.rollback()


def test_comment_and_activity_log_relationships(db_session: Session) -> None:
    admin = _make_user(db_session)
    dev = _make_user(db_session)
    project = create_project(db_session, name="Portal", created_by=admin.id)
    add_project_member(db_session, project.id, dev.id)
    task = create_task(
        db_session,
        project_id=project.id,
        title="Build Header",
        created_by=admin.id,
        assigned_to=dev.id,
    )

    comment = add_comment(
        db_session,
        task_id=task.id,
        user_id=dev.id,
        content="Started layout work.",
    )
    assert comment.task.id == task.id
    assert comment.author.id == dev.id

    log_entry = record_activity(
        db_session,
        user_id=dev.id,
        project_id=project.id,
        task_id=task.id,
        action="TASK_COMMENTED",
        description="Developer added a progress comment.",
    )
    assert log_entry.user.id == dev.id
    assert log_entry.project.id == project.id
    assert log_entry.task.id == task.id
