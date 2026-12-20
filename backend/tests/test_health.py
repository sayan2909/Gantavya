from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


def test_health_returns_ok_and_env() -> None:
    app = create_app(Settings(app_env="staging"))
    client = TestClient(app)

    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"ok": True, "env": "staging"}


def test_v1_health_returns_ok_and_env() -> None:
    app = create_app(Settings(app_env="local"))
    client = TestClient(app)

    response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {"ok": True, "env": "local"}


def test_not_found_uses_standard_error_shape() -> None:
    client = TestClient(create_app(Settings()))

    response = client.get("/does-not-exist")

    assert response.status_code == 404
    body = response.json()
    assert body["error"]["code"] == "not_found"
    assert isinstance(body["error"]["message"], str)


def test_unhandled_exception_uses_standard_error_shape() -> None:
    app = create_app(Settings())

    @app.get("/boom")
    def boom() -> None:
        raise RuntimeError("secret failure")

    client = TestClient(app, raise_server_exceptions=False)
    response = client.get("/boom")

    assert response.status_code == 500
    assert response.json() == {
        "error": {"code": "internal_error", "message": "Internal server error"}
    }


def test_cors_allows_configured_origins() -> None:
    app = create_app(Settings(cors_origins="https://gantavya.example, http://localhost:3000"))
    client = TestClient(app)

    response = client.options(
        "/health",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "GET",
        },
    )

    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "http://localhost:3000"


def test_blank_app_env_defaults_to_local() -> None:
    settings = Settings(app_env="")  # type: ignore[arg-type]
    assert settings.app_env == "local"
