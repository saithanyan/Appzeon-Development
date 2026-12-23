from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


def test_health_endpoint() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert "service" in data
    assert "version" in data
    assert "environment" in data


def test_database_health_endpoint_connected() -> None:
    mock_connection = MagicMock()
    mock_engine = MagicMock()
    mock_engine.connect.return_value.__enter__.return_value = mock_connection

    with patch("app.routers.health.get_engine", return_value=mock_engine):
        response = client.get("/health/database")

    assert response.status_code == 200
    assert response.json() == {
        "status": "healthy",
        "database": "connected",
    }
    mock_connection.execute.assert_called_once()


def test_database_health_endpoint_unconfigured() -> None:
    with patch(
        "app.routers.health.get_engine",
        side_effect=RuntimeError("DATABASE_URL is not configured."),
    ):
        response = client.get("/health/database")

    assert response.status_code == 503
    data = response.json()
    assert data["status"] == "unhealthy"
    assert data["database"] == "disconnected"
    assert data["error"] == "RuntimeError"
