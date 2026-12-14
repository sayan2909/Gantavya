import uuid
from typing import Annotated, Any

from cachetools import TTLCache
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from psycopg import Connection

from app.core.ratelimit import check_search_limits
from app.db.pool import db_session
from app.routers._mappers import build_stop_ref
from app.schemas.common import StopRef
from app.schemas.journeys import (
    CoordPoint,
    Journey,
    SearchRequest,
    SearchResponse,
    StopPoint,
)
from app.services.baseline import build_baseline_journey
from app.services.deeplinks import build_booking_links
from app.services.routing import (
    TransportGraph,
    build_graph,
    find_journeys,
    haversine_m,
)

router = APIRouter(tags=["journeys"])

SEARCH_CACHE_TTL_SECONDS = 10 * 60
SNAPSHOT_CACHE_TTL_SECONDS = 60 * 60
THIN_DATA_NOTICE = "Fare estimates are based on limited reports. Add what you know."
REGION_LOOKUP_MAX_M = 50000.0


def ensure_journey_caches(
    app: Any,
) -> tuple[TTLCache[Any, SearchResponse], TTLCache[str, SearchResponse]]:
    if not hasattr(app.state, "search_cache"):
        app.state.search_cache = TTLCache(maxsize=1024, ttl=SEARCH_CACHE_TTL_SECONDS)
    if not hasattr(app.state, "snapshot_cache"):
        app.state.snapshot_cache = TTLCache(maxsize=2048, ttl=SNAPSHOT_CACHE_TTL_SECONDS)
    return app.state.search_cache, app.state.snapshot_cache


def get_cached_graph(app: Any, conn: Connection) -> TransportGraph:
    graph = getattr(app.state, "transport_graph", None)
    if graph is None:
        graph = build_graph(conn)
        app.state.transport_graph = graph
    return graph


def rebuild_cached_graph(app: Any, conn: Connection) -> TransportGraph:
    graph = build_graph(conn)
    app.state.transport_graph = graph
    if hasattr(app.state, "search_cache"):
        app.state.search_cache.clear()
    return graph


def _endpoint_cache_key(point: CoordPoint | StopPoint) -> tuple[Any, ...]:
    if isinstance(point, StopPoint):
        return ("stop", point.stop_id)
    return ("coord", round(point.lat, 4), round(point.lng, 4))


def _resolve_stop_ref_and_region(
    graph: TransportGraph,
    point: CoordPoint | StopPoint,
    label: str,
    lang: str,
) -> tuple[StopRef, str]:
    if isinstance(point, StopPoint):
        stop = graph.stops.get(point.stop_id)
        if stop is None:
            raise HTTPException(
                status_code=404,
                detail={"code": "not_found", "message": f"Stop not found: {point.stop_id}"},
            )
        return build_stop_ref(stop, lang=lang), str(stop.get("region_code") or "IN")

    nearest_region = "IN"
    best_dist = REGION_LOOKUP_MAX_M
    for stop in graph.stops.values():
        dist = haversine_m(point.lat, point.lng, float(stop["lat"]), float(stop["lng"]))
        if dist <= best_dist:
            best_dist = dist
            nearest_region = str(stop.get("region_code") or "IN")
    ref = StopRef(
        id=None,
        name=label,
        name_bn=None,
        lat=point.lat,
        lng=point.lng,
        landmark_hint=None,
    )
    return ref, nearest_region


def _attach_booking_links(journey: Journey) -> Journey:
    if not journey.legs:
        return journey
    first = journey.legs[0].from_stop
    last = journey.legs[-1].to_stop
    dist_km = haversine_m(first.lat, first.lng, last.lat, last.lng) / 1000.0
    links = build_booking_links(
        first.lat,
        first.lng,
        last.lat,
        last.lng,
        modes=[leg.mode for leg in journey.legs],
        distance_km=dist_km,
    )
    return journey.model_copy(update={"booking_links": links})


@router.post("/journeys/search", response_model=SearchResponse)
def post_journeys_search(
    body: SearchRequest,
    request: Request,
    conn: Annotated[Connection, Depends(db_session)],
    x_device_id: Annotated[str | None, Header(alias="X-Device-Id")] = None,
) -> SearchResponse:
    check_search_limits(request, x_device_id)
    search_cache, snapshot_cache = ensure_journey_caches(request.app)
    graph = get_cached_graph(request.app, conn)

    origin_ref, origin_region = _resolve_stop_ref_and_region(
        graph, body.origin, "Origin", body.lang
    )
    dest_ref, _ = _resolve_stop_ref_and_region(graph, body.destination, "Destination", body.lang)

    cache_key = (
        _endpoint_cache_key(body.origin),
        _endpoint_cache_key(body.destination),
        body.preference,
        body.group_size,
        body.max_transfers,
        tuple(sorted(body.avoid_modes)),
        body.lang,
    )

    cached = search_cache.get(cache_key)
    if cached is not None:
        snapshot_cache[cached.search_id] = cached
        return cached

    use_db_snap = getattr(request.app.state, "use_db_snapping", True)
    journeys = find_journeys(graph, body, conn=conn if use_db_snap else None)
    notice: str | None = None

    if journeys:
        journeys = [_attach_booking_links(j) for j in journeys]
        if all(j.fare.confidence in {"unverified", "early"} for j in journeys):
            notice = THIN_DATA_NOTICE
    else:
        ors_api_key = getattr(request.app.state.settings, "ors_api_key", "")
        baseline = build_baseline_journey(
            conn,
            origin_ref=origin_ref,
            dest_ref=dest_ref,
            origin_region=origin_region,
            group_size=body.group_size,
            ors_api_key=ors_api_key,
        )
        journeys = [baseline]
        notice = baseline.notice

    search_id = f"s-{uuid.uuid4().hex[:12]}"
    response = SearchResponse(search_id=search_id, journeys=journeys, notice=notice)
    search_cache[cache_key] = response
    snapshot_cache[search_id] = response
    return response


@router.get("/journeys/{search_id}/{journey_id}", response_model=Journey)
def get_journey_snapshot(
    search_id: str,
    journey_id: str,
    request: Request,
) -> Journey:
    _, snapshot_cache = ensure_journey_caches(request.app)
    cached = snapshot_cache.get(search_id)
    if cached is None:
        raise HTTPException(
            status_code=404,
            detail={"code": "not_found", "message": "Search snapshot not found or expired"},
        )
    for journey in cached.journeys:
        if journey.id == journey_id:
            return journey
    raise HTTPException(
        status_code=404,
        detail={"code": "not_found", "message": "Journey not found"},
    )
