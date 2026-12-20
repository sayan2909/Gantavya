from http import HTTPStatus

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.config import Settings, get_settings
from app.routers import (
    admin,
    auth,
    fares,
    internal,
    journeys,
    legs,
    me,
    places,
    reports,
    stops,
    trips,
)

_STATUS_CODES: dict[int, str] = {
    HTTPStatus.BAD_REQUEST: "bad_request",
    HTTPStatus.UNAUTHORIZED: "unauthorized",
    HTTPStatus.FORBIDDEN: "forbidden",
    HTTPStatus.NOT_FOUND: "not_found",
    HTTPStatus.METHOD_NOT_ALLOWED: "method_not_allowed",
    HTTPStatus.UNPROCESSABLE_ENTITY: "validation_error",
    HTTPStatus.TOO_MANY_REQUESTS: "rate_limited",
    HTTPStatus.INTERNAL_SERVER_ERROR: "internal_error",
}


def _error_response(status_code: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={"error": {"code": code, "message": message}},
    )


def create_app(settings: Settings | None = None) -> FastAPI:
    """Create and configure the FastAPI application."""
    cfg = settings or get_settings()
    application = FastAPI(title="Gantavya API", version="0.1.0")
    application.state.settings = cfg

    application.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origin_list,
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @application.exception_handler(StarletteHTTPException)
    @application.exception_handler(RequestValidationError)
    @application.exception_handler(Exception)
    async def standard_error_handler(request: Request, exc: Exception) -> JSONResponse:
        if isinstance(exc, RequestValidationError):
            messages = "; ".join(
                f"{'.'.join(str(loc) for loc in err['loc'])}: {err['msg']}"
                for err in exc.errors()
            )
            return _error_response(
                HTTPStatus.UNPROCESSABLE_ENTITY,
                "validation_error",
                messages or "Invalid request",
            )

        if isinstance(exc, StarletteHTTPException):
            code = _STATUS_CODES.get(exc.status_code, f"http_{exc.status_code}")
            if isinstance(exc.detail, dict):
                code = str(exc.detail.get("code", code))
                message = str(exc.detail.get("message", "Request failed"))
            else:
                message = str(exc.detail) if exc.detail else "Request failed"
            return _error_response(exc.status_code, code, message)

        return _error_response(
            HTTPStatus.INTERNAL_SERVER_ERROR,
            "internal_error",
            "Internal server error",
        )

    async def health() -> dict[str, object]:
        return {"ok": True, "env": cfg.app_env}

    application.add_api_route("/health", health, methods=["GET"], tags=["health"])
    application.add_api_route("/api/v1/health", health, methods=["GET"], tags=["health"])

    application.include_router(auth.router, prefix="/api/v1")
    application.include_router(me.router, prefix="/api/v1")
    application.include_router(places.router, prefix="/api/v1")
    application.include_router(stops.router, prefix="/api/v1")
    application.include_router(legs.router, prefix="/api/v1")
    application.include_router(journeys.router, prefix="/api/v1")
    application.include_router(fares.router, prefix="/api/v1")
    application.include_router(trips.router, prefix="/api/v1")
    application.include_router(reports.router, prefix="/api/v1")
    application.include_router(admin.router, prefix="/api/v1")
    application.include_router(internal.router, prefix="/api/v1")

    return application


app = create_app()
