from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from psycopg import Connection

from app.core.ratelimit import check_write_limits
from app.core.security import require_active_user, verify_turnstile_if_configured
from app.db.pool import db_session
from app.db.queries import reads as read_queries
from app.routers._mappers import (
    build_fare_observation_item,
    build_leg_fare,
    build_schedule,
    build_stop_ref,
    format_iso,
    localize_directions,
)
from app.schemas.auth import SuggestLegRequest
from app.schemas.common import Lang
from app.schemas.contributions import OkResponse
from app.schemas.reads import LegDetailResponse
from app.services.imports import VALID_MODES

router = APIRouter(tags=["legs"])


@router.get("/legs/{leg_id}", response_model=LegDetailResponse)
def get_leg_detail(
    leg_id: UUID,
    conn: Annotated[Connection, Depends(db_session)],
    lang: Annotated[Lang, Query()] = "en",
) -> LegDetailResponse:
    row = read_queries.get_leg_by_id(conn, leg_id)
    if row is None:
        raise HTTPException(
            status_code=404,
            detail={"code": "not_found", "message": "Leg not found"},
        )

    history = read_queries.get_fare_history_for_leg(conn, leg_id)
    return LegDetailResponse(
        id=str(row["id"]),
        from_stop=build_stop_ref(row, prefix="from_", lang=lang),
        to_stop=build_stop_ref(row, prefix="to_", lang=lang),
        mode=str(row["mode"]),
        operator=row.get("operator"),
        vehicle_type=row.get("vehicle_type"),
        fare_basis=row["fare_basis"],
        fare_type=str(row["fare_type"]),
        typical_minutes=int(row["typical_minutes"]),
        distance_km=float(row["distance_km"]) if row.get("distance_km") is not None else None,
        reliability=float(row["reliability"]),
        directions=localize_directions(row.get("directions"), lang),
        notes=row.get("notes"),
        last_verified_at=format_iso(row.get("last_verified_at")),
        fare=build_leg_fare(row),
        schedule=build_schedule(row),
        fare_history=[build_fare_observation_item(item) for item in history],
    )


@router.post("/legs", response_model=OkResponse)
def post_suggest_leg(
    body: SuggestLegRequest,
    request: Request,
    user: Annotated[dict[str, Any], Depends(require_active_user)],
    conn: Annotated[Connection, Depends(db_session)],
    x_device_id: Annotated[str | None, Header(alias="X-Device-Id")] = None,
) -> OkResponse:
    verify_turnstile_if_configured(request, body.turnstile_token)
    check_write_limits(request, x_device_id, user_id=str(user["id"]))

    if body.from_stop == body.to_stop:
        raise HTTPException(
            status_code=422,
            detail={"code": "invalid_leg", "message": "from_stop and to_stop must differ"},
        )
    mode = body.mode.strip().lower()
    if mode not in VALID_MODES:
        raise HTTPException(
            status_code=422,
            detail={"code": "invalid_mode", "message": f"Invalid mode: {body.mode}"},
        )

    with conn.transaction():
        row = conn.execute(
            """
            INSERT INTO legs (
                from_stop, to_stop, mode, operator, vehicle_type,
                fare_basis, fare_type, seed_fare_low, seed_fare_high,
                typical_minutes, notes, status, source, created_by
            ) VALUES (
                %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'pending', 'community', %s::uuid
            )
            RETURNING id::text AS id
            """,
            (
                body.from_stop,
                body.to_stop,
                mode,
                body.operator,
                body.vehicle_type,
                body.fare_basis,
                body.fare_type,
                body.seed_fare_low,
                body.seed_fare_high,
                body.typical_minutes,
                body.notes,
                user["id"],
            ),
        ).fetchone()
    return OkResponse(ok=True, id=str(row["id"]) if row else None)
