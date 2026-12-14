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
    pick_localized_hint,
)
from app.schemas.auth import SuggestStopRequest
from app.schemas.common import Confidence, Lang
from app.schemas.contributions import OkResponse
from app.schemas.reads import (
    CoverageResponse,
    HubItem,
    HubsResponse,
    NearStopItem,
    StopDetailResponse,
    StopOutgoingLeg,
    StopsNearResponse,
)
from app.services.imports import VALID_STOP_TYPES, build_search_text

router = APIRouter(tags=["stops"])

_ALL_CONFIDENCES: tuple[Confidence, ...] = (
    "official",
    "strong",
    "good",
    "early",
    "unverified",
)


def _parse_near(near: str) -> tuple[float, float]:
    parts = [p.strip() for p in near.split(",")]
    if len(parts) != 2:
        raise HTTPException(
            status_code=422,
            detail={"code": "invalid_coordinates", "message": "near must be lat,lng"},
        )
    try:
        lat = float(parts[0])
        lng = float(parts[1])
    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail={"code": "invalid_coordinates", "message": "near must be numeric lat,lng"},
        ) from exc
    if not (-90.0 <= lat <= 90.0 and -180.0 <= lng <= 180.0):
        raise HTTPException(
            status_code=422,
            detail={"code": "invalid_coordinates", "message": "near coordinates out of range"},
        )
    return lat, lng


@router.get("/stops", response_model=StopsNearResponse)
def get_stops_near(
    near: Annotated[str, Query(description="lat,lng")],
    conn: Annotated[Connection, Depends(db_session)],
    radius: Annotated[float, Query(gt=0.0, le=50000.0)] = 1000.0,
    type: Annotated[str | None, Query()] = None,
    lang: Annotated[Lang, Query()] = "en",
) -> StopsNearResponse:
    lat, lng = _parse_near(near)
    rows = read_queries.find_near_stops(
        conn,
        lat=lat,
        lng=lng,
        radius_m=radius,
        stop_type=type,
    )
    items = [
        NearStopItem(
            id=str(row["id"]),
            name=str(row["name"]),
            name_bn=row.get("name_bn"),
            type=str(row["type"]),
            lat=float(row["lat"]),
            lng=float(row["lng"]),
            distance_m=round(float(row["distance_m"]), 1),
            landmark_hint=pick_localized_hint(
                row.get("landmark_hint"),
                row.get("landmark_hint_bn"),
                lang,
            ),
            photo_urls=list(row.get("photo_urls") or []),
            zone=str(row["zone"]),
            region_code=str(row["region_code"]),
            last_verified_at=format_iso(row.get("last_verified_at")),
        )
        for row in rows
    ]
    return StopsNearResponse(stops=items)


@router.get("/stops/{stop_id}", response_model=StopDetailResponse)
def get_stop_detail(
    stop_id: UUID,
    conn: Annotated[Connection, Depends(db_session)],
    lang: Annotated[Lang, Query()] = "en",
) -> StopDetailResponse:
    stop = read_queries.get_stop_by_id(conn, stop_id)
    if stop is None:
        raise HTTPException(
            status_code=404,
            detail={"code": "not_found", "message": "Stop not found"},
        )

    leg_rows = read_queries.get_outgoing_legs_for_stop(conn, stop_id)
    fare_rows = read_queries.get_recent_fares_for_stop(conn, stop_id)

    outgoing_legs = [
        StopOutgoingLeg(
            id=str(row["id"]),
            mode=str(row["mode"]),
            operator=row.get("operator"),
            vehicle_type=row.get("vehicle_type"),
            typical_minutes=int(row["typical_minutes"]),
            distance_km=float(row["distance_km"]) if row.get("distance_km") is not None else None,
            reliability=float(row["reliability"]),
            to_stop=build_stop_ref(row, prefix="to_", lang=lang),
            fare=build_leg_fare(row),
            schedule=build_schedule(row),
        )
        for row in leg_rows
    ]

    return StopDetailResponse(
        id=str(stop["id"]),
        name=str(stop["name"]),
        name_bn=stop.get("name_bn"),
        aliases=list(stop.get("aliases") or []),
        type=str(stop["type"]),
        lat=float(stop["lat"]),
        lng=float(stop["lng"]),
        landmark_hint=pick_localized_hint(
            stop.get("landmark_hint"),
            stop.get("landmark_hint_bn"),
            lang,
        ),
        landmark_hint_bn=stop.get("landmark_hint_bn"),
        photo_urls=list(stop.get("photo_urls") or []),
        zone=str(stop["zone"]),
        region_code=str(stop["region_code"]),
        last_verified_at=format_iso(stop.get("last_verified_at")),
        outgoing_legs=outgoing_legs,
        recent_fares=[build_fare_observation_item(row) for row in fare_rows],
    )


@router.get("/hubs", response_model=HubsResponse)
def get_hubs(
    conn: Annotated[Connection, Depends(db_session)],
    lang: Annotated[Lang, Query()] = "en",
) -> HubsResponse:
    rows = read_queries.list_hub_stops(conn)
    hubs = [
        HubItem(
            id=str(row["id"]),
            name=str(row["name"]),
            name_bn=row.get("name_bn"),
            type=str(row["type"]),
            lat=float(row["lat"]),
            lng=float(row["lng"]),
            landmark_hint=pick_localized_hint(
                row.get("landmark_hint"),
                row.get("landmark_hint_bn"),
                lang,
            ),
            photo_urls=list(row.get("photo_urls") or []),
            zone=str(row["zone"]),
            outgoing_leg_count=int(row.get("outgoing_leg_count") or 0),
        )
        for row in rows
    ]
    return HubsResponse(hubs=hubs)


@router.get("/coverage", response_model=CoverageResponse)
def get_coverage(
    conn: Annotated[Connection, Depends(db_session)],
) -> CoverageResponse:
    stats = read_queries.get_coverage_stats(conn)
    mix: dict[Confidence, int] = {key: 0 for key in _ALL_CONFIDENCES}
    for row in stats.get("mix_rows") or []:
        conf = row.get("confidence")
        if conf in mix:
            mix[conf] = int(row.get("cnt") or 0)

    return CoverageResponse(
        zone=str(stats.get("zone") or "kolkata"),
        stops_count=int(stats.get("stops_count") or 0),
        legs_count=int(stats.get("legs_count") or 0),
        fare_observations_count=int(stats.get("fare_observations_count") or 0),
        route_pages_count=int(stats.get("route_pages_count") or 0),
        confidence_mix=mix,
    )


@router.post("/stops", response_model=OkResponse)
def post_suggest_stop(
    body: SuggestStopRequest,
    request: Request,
    user: Annotated[dict[str, Any], Depends(require_active_user)],
    conn: Annotated[Connection, Depends(db_session)],
    x_device_id: Annotated[str | None, Header(alias="X-Device-Id")] = None,
) -> OkResponse:
    verify_turnstile_if_configured(request, body.turnstile_token)
    check_write_limits(request, x_device_id, user_id=str(user["id"]))

    stop_type = body.type.strip().lower()
    if stop_type not in VALID_STOP_TYPES:
        raise HTTPException(
            status_code=422,
            detail={"code": "invalid_stop_type", "message": f"Invalid stop type: {body.type}"},
        )

    search_text = build_search_text(body.name, body.name_bn, body.aliases)
    with conn.transaction():
        row = conn.execute(
            """
            INSERT INTO stops (
                name, name_bn, aliases, search_text, type, location,
                landmark_hint, landmark_hint_bn, zone, region_code,
                source, status, created_by
            ) VALUES (
                %s, %s, %s, %s, %s, ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography,
                %s, %s, %s, %s, 'community', 'pending', %s::uuid
            )
            RETURNING id::text AS id
            """,
            (
                body.name.strip(),
                body.name_bn,
                body.aliases,
                search_text,
                stop_type,
                body.lng,
                body.lat,
                body.landmark_hint,
                body.landmark_hint_bn,
                body.zone.strip().lower(),
                body.region_code.strip().upper(),
                user["id"],
            ),
        ).fetchone()
    return OkResponse(ok=True, id=str(row["id"]) if row else None)
