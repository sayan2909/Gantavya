from typing import Annotated

from fastapi import APIRouter, Depends, Request
from psycopg import Connection

from app.core.ratelimit import check_write_limits
from app.core.security import require_device_id, verify_turnstile_if_configured
from app.db.pool import db_session
from app.schemas.contributions import OkResponse, ReportRequest

router = APIRouter(tags=["reports"])


@router.post("/reports", response_model=OkResponse)
def post_report(
    body: ReportRequest,
    request: Request,
    device_id: Annotated[str, Depends(require_device_id)],
    conn: Annotated[Connection, Depends(db_session)],
) -> OkResponse:
    if body.hp.strip():
        return OkResponse(ok=True)

    verify_turnstile_if_configured(request, body.turnstile_token)
    check_write_limits(request, device_id)

    with conn.transaction():
        row = conn.execute(
            """
            INSERT INTO reports (kind, target_type, target_id, note, device_id, status)
            VALUES (%s, %s, %s, %s, %s, 'open')
            RETURNING id::text AS id
            """,
            (
                body.kind,
                body.target_type,
                body.target_id,
                body.note,
                device_id,
            ),
        ).fetchone()

    return OkResponse(ok=True, id=str(row["id"]) if row else None)
