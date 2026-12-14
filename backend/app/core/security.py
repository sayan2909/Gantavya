import hashlib
import hmac
import secrets
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any

import httpx
import jwt
from fastapi import Depends, Header, HTTPException, Request
from jwt import InvalidTokenError
from psycopg import Connection

from app.db.pool import db_session

TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify"
ACCESS_TOKEN_TTL_MINUTES = 15
REFRESH_TOKEN_TTL_DAYS = 30
OTP_TTL_MINUTES = 10
OTP_MAX_ATTEMPTS = 5


@dataclass(frozen=True)
class Actor:
    label: str
    user_id: str | None = None


def hmac_hash(secret: str, value: str) -> str:
    """Compute HMAC-SHA256 hex digest using secret."""
    if not secret:
        raise ValueError("JWT_SECRET is not configured")
    return hmac.new(
        secret.encode("utf-8"),
        value.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def create_access_token(
    *,
    user_id: str,
    role: str,
    secret: str,
    now: datetime | None = None,
) -> str:
    """Issue an HS256 JWT access token valid for 15 minutes."""
    if not secret:
        raise ValueError("JWT_SECRET is not configured")
    issued = now or datetime.now(UTC)
    payload = {
        "sub": user_id,
        "role": role,
        "iat": int(issued.timestamp()),
        "exp": int((issued + timedelta(minutes=ACCESS_TOKEN_TTL_MINUTES)).timestamp()),
    }
    return str(jwt.encode(payload, secret, algorithm="HS256"))


def decode_access_token(token: str, secret: str) -> dict[str, Any]:
    """Decode and verify an HS256 JWT access token."""
    if not secret:
        raise HTTPException(
            status_code=401,
            detail={"code": "unauthorized", "message": "Authentication is not configured"},
        )
    try:
        return dict(jwt.decode(token, secret, algorithms=["HS256"]))
    except InvalidTokenError as exc:
        raise HTTPException(
            status_code=401,
            detail={"code": "unauthorized", "message": "Invalid or expired token"},
        ) from exc


def generate_refresh_token() -> str:
    """Generate a high-entropy URL-safe refresh token."""
    return secrets.token_urlsafe(32)


def require_device_id(
    x_device_id: Annotated[str | None, Header(alias="X-Device-Id")] = None,
) -> str:
    """Require a non-empty X-Device-Id header on public write endpoints."""
    cleaned = (x_device_id or "").strip()
    if not cleaned:
        raise HTTPException(
            status_code=400,
            detail={"code": "missing_device_id", "message": "X-Device-Id header is required"},
        )
    return cleaned


def _extract_bearer_token(authorization: str | None) -> str | None:
    if not authorization:
        return None
    parts = authorization.split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer" or not parts[1].strip():
        raise HTTPException(
            status_code=401,
            detail={"code": "unauthorized", "message": "Invalid authorization header"},
        )
    return parts[1].strip()


def _load_user_row(conn: Connection, user_id: str) -> dict[str, Any] | None:
    return conn.execute(
        """
        SELECT
            id::text AS id,
            google_sub,
            email,
            display_name,
            language,
            role,
            trust_score,
            banned,
            consent_at
        FROM users
        WHERE id = %s::uuid
        """,
        (user_id,),
    ).fetchone()


def get_current_user(
    request: Request,
    conn: Annotated[Connection, Depends(db_session)],
    authorization: Annotated[str | None, Header(alias="Authorization")] = None,
) -> dict[str, Any] | None:
    """Optionally authenticate via Authorization: Bearer <jwt>."""
    token = _extract_bearer_token(authorization)
    if token is None:
        return None
    secret = getattr(request.app.state.settings, "jwt_secret", "")
    claims = decode_access_token(token, secret)
    user_id = claims.get("sub")
    if not user_id:
        raise HTTPException(
            status_code=401,
            detail={"code": "unauthorized", "message": "Invalid token subject"},
        )
    user = _load_user_row(conn, str(user_id))
    if user is None:
        raise HTTPException(
            status_code=401,
            detail={"code": "unauthorized", "message": "User not found"},
        )
    return user


def require_user(
    user: Annotated[dict[str, Any] | None, Depends(get_current_user)],
) -> dict[str, Any]:
    """Require an authenticated user."""
    if user is None:
        raise HTTPException(
            status_code=401,
            detail={"code": "unauthorized", "message": "Sign-in required"},
        )
    return user


def require_active_user(
    user: Annotated[dict[str, Any], Depends(require_user)],
) -> dict[str, Any]:
    """Require an authenticated, non-banned user for write actions."""
    if user.get("banned"):
        raise HTTPException(
            status_code=403,
            detail={"code": "forbidden", "message": "Account is suspended"},
        )
    return user


def require_role(*roles: str) -> Callable[..., dict[str, Any]]:
    """Dependency factory requiring an active user with one of the specified roles."""

    def _dependency(
        user: Annotated[dict[str, Any], Depends(require_active_user)],
    ) -> dict[str, Any]:
        if user.get("role") not in roles:
            raise HTTPException(
                status_code=403,
                detail={"code": "forbidden", "message": "Insufficient permissions"},
            )
        return user

    return _dependency


def require_moderator_or_admin(
    request: Request,
    conn: Annotated[Connection, Depends(db_session)],
    authorization: Annotated[str | None, Header(alias="Authorization")] = None,
    x_admin_token: Annotated[str | None, Header(alias="X-Admin-Token")] = None,
) -> Actor:
    """Allow moderator/admin Bearer JWT or valid X-Admin-Token (when ADMIN_TOKEN is set)."""
    if authorization:
        user = get_current_user(request, conn, authorization)
        assert user is not None
        if user.get("banned") or user.get("role") not in {"moderator", "admin"}:
            raise HTTPException(
                status_code=403,
                detail={"code": "forbidden", "message": "Moderator or admin role required"},
            )
        return Actor(label=str(user["role"]), user_id=str(user["id"]))

    expected = getattr(request.app.state.settings, "admin_token", "")
    if expected and x_admin_token and hmac.compare_digest(x_admin_token, expected):
        return Actor(label="admin", user_id=None)

    raise HTTPException(
        status_code=401,
        detail={"code": "unauthorized", "message": "Invalid admin credentials"},
    )


def verify_turnstile_if_configured(
    request: Request,
    token: str | None,
    *,
    required_in_prod: bool = False,
    http_client: httpx.Client | None = None,
) -> None:
    """Verify Cloudflare Turnstile token when TURNSTILE_SECRET is set."""
    settings = request.app.state.settings
    secret = getattr(settings, "turnstile_secret", "")
    app_env = getattr(settings, "app_env", "local")
    if not secret:
        if required_in_prod and app_env == "production" and not (token and token.strip()):
            raise HTTPException(
                status_code=400,
                detail={"code": "turnstile_required", "message": "Bot verification is required"},
            )
        return
    if not token or not token.strip():
        raise HTTPException(
            status_code=400,
            detail={"code": "turnstile_required", "message": "Bot verification is required"},
        )
    remote_ip = request.client.host if request.client else None
    data = {"secret": secret, "response": token.strip()}
    if remote_ip:
        data["remoteip"] = remote_ip

    try:
        if http_client is not None:
            resp = http_client.post(TURNSTILE_VERIFY_URL, data=data, timeout=4.0)
        else:
            with httpx.Client(timeout=4.0) as client:
                resp = client.post(TURNSTILE_VERIFY_URL, data=data)
        resp.raise_for_status()
        ok = bool(resp.json().get("success"))
    except (httpx.HTTPError, ValueError):
        ok = False

    if not ok:
        raise HTTPException(
            status_code=403,
            detail={"code": "turnstile_failed", "message": "Bot verification failed"},
        )
