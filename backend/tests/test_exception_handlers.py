from fastapi import APIRouter, Query
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from main import create_application


def _build_test_client() -> TestClient:
    test_app = create_application()
    extra_router = APIRouter()

    @extra_router.get("/_test/validate")
    def trigger_validation(count: int = Query(..., ge=1)) -> dict[str, int]:
        return {"count": count}

    @extra_router.get("/_test/db-error")
    def trigger_db_error() -> None:
        raise OperationalError(
            "SELECT * FROM users WHERE password='secret'",
            {},
            Exception("connection refused"),
        )

    @extra_router.get("/_test/unexpected-error")
    def trigger_unexpected_error() -> None:
        raise RuntimeError("sensitive internal traceback detail")

    test_app.include_router(extra_router)
    return TestClient(test_app, raise_server_exceptions=False)


def test_request_validation_error_returns_consistent_422() -> None:
    client = _build_test_client()
    response = client.get("/_test/validate?count=not-an-int")
    assert response.status_code == 422
    data = response.json()
    assert data["detail"] == "Request validation failed."
    assert isinstance(data["errors"], list)
    assert len(data["errors"]) >= 1
    assert "field" in data["errors"][0]
    assert "message" in data["errors"][0]


def test_sqlalchemy_error_returns_safe_500_without_leaking_sql() -> None:
    client = _build_test_client()
    response = client.get("/_test/db-error")
    assert response.status_code == 500
    data = response.json()
    assert data == {"detail": "A database error occurred. Please try again later."}
    assert "SELECT" not in response.text
    assert "secret" not in response.text


def test_unexpected_exception_returns_safe_500_without_stack_trace() -> None:
    client = _build_test_client()
    response = client.get("/_test/unexpected-error")
    assert response.status_code == 500
    data = response.json()
    assert data == {"detail": "An unexpected internal server error occurred."}
    assert "sensitive internal traceback detail" not in response.text
