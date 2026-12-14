import json
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Request
from psycopg import Connection

from app.core.ratelimit import check_write_limits
from app.core.security import get_current_user, require_device_id
from app.db.pool import db_session
from app.schemas.contributions import OkResponse, TripFeedbackRequest

router = APIRouter(tags=["trips"])


@router.post("/trips/feedback", response_model=OkResponse)
def post_trip_feedback(
    body: TripFeedbackRequest,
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

    user_id = str(user["id"]) if user is not None else None
    check_write_limits(request, device_id, user_id=user_id)

    with conn.transaction():
        row = conn.execute(
            """
            INSERT INTO trip_feedback (
                search_id, journey_snapshot, actual_minutes, actual_cost,
                delay_minutes, rating, notes, device_id, user_id
            ) VALUES (%s, %s::jsonb, %s, %s, %s, %s, %s, %s, %s::uuid)
            RETURNING id::text AS id
            """,
            (
                body.search_id,
                json.dumps(body.journey_snapshot),
                body.actual_minutes,
                body.actual_cost,
                body.delay_minutes,
                body.rating,
                body.notes,
                device_id,
                user_id,
            ),
        ).fetchone()

    return OkResponse(ok=True, id=str(row["id"]) if row else None)
