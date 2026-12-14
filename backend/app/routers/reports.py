from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Request
from psycopg import Connection

from app.core.ratelimit import check_write_limits
from app.core.security import get_current_user, require_device_id, verify_turnstile_if_configured
from app.db.pool import db_session
from app.schemas.contributions import OkResponse, ReportRequest

router = APIRouter(tags=["reports"])


@router.post("/reports", response_model=OkResponse)
def post_report(
    body: ReportRequest,
    request: Request,
    device_id: Annotated[str, Depends(require_device_id)],
    conn: Annotated[Connection, Depends(db_session)],
    user: Annotated[dict[str, Any] | None, Depends(get_current_user)] = None,
) -> OkResponse:
    if body.hp.strip():
        return OkResponse(ok=True)

    if user is not None and user.get("banned"):
        raise HTTPException(
            status_code=403,
            detail={"code": "forbidden", "message": "Account is suspended"},
        )

    verify_turnstile_if_configured(request, body.turnstile_token)
    user_id = str(user["id"]) if user is not None else None
    check_write_limits(request, device_id, user_id=user_id)

    with conn.transaction():
        row = conn.execute(
            """
            INSERT INTO reports (kind, target_type, target_id, note, device_id, status, user_id)
            VALUES (%s, %s, %s, %s, %s, 'open', %s::uuid)
            RETURNING id::text AS id
            """,
            (
                body.kind,
                body.target_type,
                body.target_id,
                body.note,
                device_id,
                user_id,
            ),
        ).fetchone()

    return OkResponse(ok=True, id=str(row["id"]) if row else None)
