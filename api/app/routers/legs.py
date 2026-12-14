from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from psycopg import Connection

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
from app.schemas.common import Lang
from app.schemas.reads import LegDetailResponse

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
