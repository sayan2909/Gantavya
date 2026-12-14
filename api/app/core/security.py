import hmac
from typing import Annotated

import httpx
from fastapi import Header, HTTPException, Request

TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify"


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


def require_admin_token(
    request: Request,
    x_admin_token: Annotated[str | None, Header(alias="X-Admin-Token")] = None,
) -> str:
    """Verify X-Admin-Token matches configured ADMIN_TOKEN."""
    expected = getattr(request.app.state.settings, "admin_token", "")
    if not expected or not x_admin_token or not hmac.compare_digest(x_admin_token, expected):
        raise HTTPException(
            status_code=401,
            detail={"code": "unauthorized", "message": "Invalid admin token"},
        )
    return "admin"


def verify_turnstile_if_configured(
    request: Request,
    token: str | None,
    *,
    http_client: httpx.Client | None = None,
) -> None:
    """Verify Cloudflare Turnstile token when TURNSTILE_SECRET is set."""
    secret = getattr(request.app.state.settings, "turnstile_secret", "")
    if not secret:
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
