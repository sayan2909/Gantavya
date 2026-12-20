import logging
import secrets
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token
from psycopg import Connection

from app.core.ratelimit import check_otp_request_limits, get_client_ip
from app.core.security import (
    ACCESS_TOKEN_TTL_MINUTES,
    OTP_MAX_ATTEMPTS,
    OTP_TTL_MINUTES,
    REFRESH_TOKEN_TTL_DAYS,
    create_access_token,
    generate_refresh_token,
    hmac_hash,
    verify_turnstile_if_configured,
)
from app.db.pool import db_session
from app.routers._mappers import format_iso
from app.schemas.auth import (
    AuthTokensResponse,
    EmailOtpRequest,
    EmailOtpVerifyRequest,
    GoogleAuthRequest,
    RefreshTokenRequest,
    UserProfile,
)
from app.schemas.contributions import OkResponse

router = APIRouter(prefix="/auth", tags=["auth"])
logger = logging.getLogger("gantavya.auth")


def _row_to_user_profile(row: dict[str, Any]) -> UserProfile:
    return UserProfile(
        id=str(row["id"]),
        email=str(row["email"]),
        display_name=row.get("display_name"),
        language=row.get("language") or "en",
        role=row.get("role") or "user",
        trust_score=float(row.get("trust_score") or 1.0),
        banned=bool(row.get("banned") or False),
        consent_at=format_iso(row.get("consent_at")),
    )


def _send_otp_email(
    *,
    to_email: str,
    code: str,
    app_env: str,
    email_api_key: str,
    email_from: str,
    nodemailer_url: str = "",
    mailer_secret: str = "",
) -> None:
    if app_env == "local":
        msg = f"Local dev OTP for {to_email}: {code} (expires in {OTP_TTL_MINUTES} minutes)"
        logger.info(msg)
        logging.getLogger("uvicorn.error").info(msg)
        print(f"[gantavya-auth] {msg}", flush=True)

    if nodemailer_url:
        try:
            with httpx.Client(timeout=10.0) as client:
                resp = client.post(
                    nodemailer_url,
                    headers={
                        "X-Mailer-Secret": mailer_secret,
                        "Content-Type": "application/json",
                    },
                    json={
                        "to": to_email,
                        "code": code,
                        "expires_minutes": OTP_TTL_MINUTES,
                    },
                )
            if resp.status_code < 400:
                return
            is_json = resp.headers.get("content-type", "").startswith("application/json")
            payload = resp.json() if is_json else {}
            err_code = str(payload.get("error", ""))
            if app_env == "local" and err_code in {
                "smtp_not_configured",
                "mailer_secret_not_configured",
            }:
                logger.warning(
                    "Nodemailer SMTP credentials not configured; using local console OTP fallback."
                )
                return
            raise HTTPException(
                status_code=502,
                detail={
                    "code": "email_send_failed",
                    "message": str(
                        payload.get("message")
                        or "Could not send sign-in email via Nodemailer. Check SMTP settings."
                    ),
                },
            )
        except httpx.HTTPError as exc:
            if app_env == "local" and not email_api_key:
                logger.warning(
                    "Nodemailer endpoint unreachable (%s); using local console OTP.",
                    exc,
                )
                return
            raise HTTPException(
                status_code=502,
                detail={
                    "code": "email_send_failed",
                    "message": "Could not reach Nodemailer service",
                },
            ) from exc

    if app_env == "local" and not (email_api_key and email_from):
        return

    if not email_api_key or not email_from:
        raise HTTPException(
            status_code=500,
            detail={"code": "email_not_configured", "message": "Email delivery is not configured"},
        )

    subject = "Your Gantavya sign-in code"
    text_body = (
        f"Your 6-digit Gantavya code is {code}. "
        f"It expires in {OTP_TTL_MINUTES} minutes. "
        "If you did not ask for this code, you can ignore this email."
    )

    with httpx.Client(timeout=5.0) as client:
        if email_api_key.startswith("xkeysib-"):
            resp = client.post(
                "https://api.brevo.com/v3/smtp/email",
                headers={"api-key": email_api_key, "Content-Type": "application/json"},
                json={
                    "sender": {"email": email_from},
                    "to": [{"email": to_email}],
                    "subject": subject,
                    "textContent": text_body,
                },
            )
        else:
            resp = client.post(
                "https://api.resend.com/emails",
                headers={
                    "Authorization": f"Bearer {email_api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "from": email_from,
                    "to": [to_email],
                    "subject": subject,
                    "text": text_body,
                },
            )
        if resp.status_code >= 400:
            raise HTTPException(
                status_code=502,
                detail={"code": "email_send_failed", "message": "Could not send sign-in email"},
            )


def _upsert_user_on_signin(
    conn: Connection,
    *,
    email: str,
    google_sub: str | None = None,
    consent: bool = False,
    admin_emails: set[str],
) -> dict[str, Any]:
    normalized_email = email.strip().lower()
    consent_ts = datetime.now(UTC) if consent else None
    existing = conn.execute(
        """
        SELECT id::text AS id, google_sub, email, display_name, language,
               role, trust_score, banned, consent_at
        FROM users
        WHERE email = %s
        """,
        (normalized_email,),
    ).fetchone()

    if existing is not None:
        if google_sub and not existing.get("google_sub"):
            conn.execute(
                "UPDATE users SET google_sub = %s WHERE id = %s::uuid",
                (google_sub, existing["id"]),
            )
            existing["google_sub"] = google_sub
        if consent_ts is not None and existing.get("consent_at") is None:
            conn.execute(
                "UPDATE users SET consent_at = %s WHERE id = %s::uuid",
                (consent_ts, existing["id"]),
            )
            existing["consent_at"] = consent_ts
        return existing

    role = "admin" if normalized_email in admin_emails else "user"
    created = conn.execute(
        """
        INSERT INTO users (google_sub, email, role, consent_at)
        VALUES (%s, %s, %s, %s)
        RETURNING id::text AS id, google_sub, email, display_name, language,
                  role, trust_score, banned, consent_at
        """,
        (google_sub, normalized_email, role, consent_ts),
    ).fetchone()
    assert created is not None
    return created


def _issue_session_tokens(
    conn: Connection,
    *,
    user: dict[str, Any],
    jwt_secret: str,
) -> AuthTokensResponse:
    if user.get("banned"):
        raise HTTPException(
            status_code=403,
            detail={"code": "forbidden", "message": "Account is suspended"},
        )
    access_token = create_access_token(
        user_id=str(user["id"]),
        role=str(user["role"]),
        secret=jwt_secret,
    )
    raw_refresh = generate_refresh_token()
    token_hash = hmac_hash(jwt_secret, raw_refresh)
    expires_at = datetime.now(UTC) + timedelta(days=REFRESH_TOKEN_TTL_DAYS)
    conn.execute(
        """
        INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
        VALUES (%s::uuid, %s, %s)
        """,
        (user["id"], token_hash, expires_at),
    )
    return AuthTokensResponse(
        access_token=access_token,
        refresh_token=raw_refresh,
        expires_in=ACCESS_TOKEN_TTL_MINUTES * 60,
        user=_row_to_user_profile(user),
    )


def verify_google_id_token(token: str, client_id: str) -> dict[str, Any]:
    """Verify a Google ID token using google-auth."""
    if not client_id:
        raise HTTPException(
            status_code=500,
            detail={"code": "google_not_configured", "message": "Google sign-in not configured"},
        )
    try:
        claims = google_id_token.verify_oauth2_token(
            token,
            google_requests.Request(),
            client_id,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=401,
            detail={"code": "unauthorized", "message": "Invalid Google ID token"},
        ) from exc
    if not claims.get("email") or not claims.get("sub"):
        raise HTTPException(
            status_code=401,
            detail={"code": "unauthorized", "message": "Google token missing email"},
        )
    return dict(claims)


@router.post("/email/request", response_model=OkResponse)
def post_email_otp_request(
    body: EmailOtpRequest,
    request: Request,
    conn: Annotated[Connection, Depends(db_session)],
) -> OkResponse:
    verify_turnstile_if_configured(request, body.turnstile_token, required_in_prod=True)
    check_otp_request_limits(request, body.email)

    settings = request.app.state.settings
    jwt_secret = getattr(settings, "jwt_secret", "")
    if not jwt_secret:
        raise HTTPException(
            status_code=500,
            detail={"code": "auth_not_configured", "message": "JWT_SECRET is not set"},
        )

    code = f"{secrets.randbelow(1_000_000):06d}"
    code_hash = hmac_hash(jwt_secret, code)
    expires_at = datetime.now(UTC) + timedelta(minutes=OTP_TTL_MINUTES)
    ip = get_client_ip(request)

    with conn.transaction():
        conn.execute(
            """
            UPDATE email_otps
            SET consumed_at = now()
            WHERE email = %s AND consumed_at IS NULL
            """,
            (body.email,),
        )
        conn.execute(
            """
            INSERT INTO email_otps (email, code_hash, expires_at, ip)
            VALUES (%s, %s, %s, %s)
            """,
            (body.email, code_hash, expires_at, ip),
        )

    _send_otp_email(
        to_email=body.email,
        code=code,
        app_env=getattr(settings, "app_env", "local"),
        email_api_key=getattr(settings, "email_api_key", ""),
        email_from=getattr(settings, "email_from", ""),
        nodemailer_url=getattr(settings, "nodemailer_url", ""),
        mailer_secret=getattr(settings, "mailer_secret", ""),
    )
    return OkResponse(ok=True)


@router.post("/email/verify", response_model=AuthTokensResponse)
def post_email_otp_verify(
    body: EmailOtpVerifyRequest,
    request: Request,
    conn: Annotated[Connection, Depends(db_session)],
) -> AuthTokensResponse:
    settings = request.app.state.settings
    jwt_secret = getattr(settings, "jwt_secret", "")
    if not jwt_secret:
        raise HTTPException(
            status_code=500,
            detail={"code": "auth_not_configured", "message": "JWT_SECRET is not set"},
        )

    otp_row = conn.execute(
        """
        SELECT id::text AS id, code_hash, expires_at, attempts
        FROM email_otps
        WHERE email = %s
          AND consumed_at IS NULL
          AND expires_at > now()
        ORDER BY created_at DESC
        LIMIT 1
        """,
        (body.email,),
    ).fetchone()

    if otp_row is None or int(otp_row["attempts"]) >= OTP_MAX_ATTEMPTS:
        raise HTTPException(
            status_code=401,
            detail={"code": "invalid_otp", "message": "Invalid or expired code"},
        )

    candidate_hash = hmac_hash(jwt_secret, body.code)
    if not secrets.compare_digest(candidate_hash, str(otp_row["code_hash"])):
        new_attempts = int(otp_row["attempts"]) + 1
        with conn.transaction():
            conn.execute(
                """
                UPDATE email_otps
                SET attempts = %s,
                    consumed_at = CASE WHEN %s >= %s THEN now() ELSE consumed_at END
                WHERE id = %s::uuid
                """,
                (new_attempts, new_attempts, OTP_MAX_ATTEMPTS, otp_row["id"]),
            )
        raise HTTPException(
            status_code=401,
            detail={"code": "invalid_otp", "message": "Invalid or expired code"},
        )

    with conn.transaction():
        conn.execute(
            "UPDATE email_otps SET consumed_at = now() WHERE id = %s::uuid",
            (otp_row["id"],),
        )
        user = _upsert_user_on_signin(
            conn,
            email=body.email,
            consent=body.consent,
            admin_emails=settings.admin_email_set,
        )
        return _issue_session_tokens(conn, user=user, jwt_secret=jwt_secret)


@router.post("/google", response_model=AuthTokensResponse)
def post_google_auth(
    body: GoogleAuthRequest,
    request: Request,
    conn: Annotated[Connection, Depends(db_session)],
) -> AuthTokensResponse:
    settings = request.app.state.settings
    jwt_secret = getattr(settings, "jwt_secret", "")
    claims = verify_google_id_token(body.id_token, getattr(settings, "google_client_id", ""))

    with conn.transaction():
        user = _upsert_user_on_signin(
            conn,
            email=str(claims["email"]),
            google_sub=str(claims["sub"]),
            consent=body.consent,
            admin_emails=settings.admin_email_set,
        )
        return _issue_session_tokens(conn, user=user, jwt_secret=jwt_secret)


@router.post("/refresh", response_model=AuthTokensResponse)
def post_refresh_token(
    body: RefreshTokenRequest,
    request: Request,
    conn: Annotated[Connection, Depends(db_session)],
) -> AuthTokensResponse:
    jwt_secret = getattr(request.app.state.settings, "jwt_secret", "")
    if not jwt_secret:
        raise HTTPException(
            status_code=401,
            detail={"code": "unauthorized", "message": "Invalid refresh token"},
        )

    token_hash = hmac_hash(jwt_secret, body.refresh_token)
    row = conn.execute(
        """
        SELECT rt.id::text AS token_id,
               u.id::text AS id,
               u.google_sub,
               u.email,
               u.display_name,
               u.language,
               u.role,
               u.trust_score,
               u.banned,
               u.consent_at
        FROM refresh_tokens rt
        JOIN users u ON u.id = rt.user_id
        WHERE rt.token_hash = %s
          AND rt.revoked_at IS NULL
          AND rt.expires_at > now()
        """,
        (token_hash,),
    ).fetchone()
    if row is None:
        raise HTTPException(
            status_code=401,
            detail={"code": "unauthorized", "message": "Invalid or expired refresh token"},
        )

    with conn.transaction():
        conn.execute(
            "UPDATE refresh_tokens SET revoked_at = now() WHERE id = %s::uuid",
            (row["token_id"],),
        )
        return _issue_session_tokens(conn, user=row, jwt_secret=jwt_secret)


@router.post("/logout", response_model=OkResponse)
def post_logout(
    body: RefreshTokenRequest,
    request: Request,
    conn: Annotated[Connection, Depends(db_session)],
) -> OkResponse:
    jwt_secret = getattr(request.app.state.settings, "jwt_secret", "")
    if jwt_secret:
        token_hash = hmac_hash(jwt_secret, body.refresh_token)
        with conn.transaction():
            conn.execute(
                """
                UPDATE refresh_tokens
                SET revoked_at = now()
                WHERE token_hash = %s AND revoked_at IS NULL
                """,
                (token_hash,),
            )
    return OkResponse(ok=True)
