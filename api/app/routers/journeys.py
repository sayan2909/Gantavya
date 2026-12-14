import json
import secrets
import uuid
from typing import Annotated, Any

from cachetools import TTLCache
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from psycopg import Connection

from app.core.ratelimit import check_search_limits
from app.db.pool import db_session
from app.routers._mappers import build_stop_ref, format_iso
from app.schemas.common import Lang, StopRef
from app.schemas.contributions import (
    RoutePageDetailResponse,
    RoutePagesResponse,
    RoutePageSummary,
    SharedJourneyResponse,
    ShareJourneyRequest,
    ShareJourneyResponse,
)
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


_SHARE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"


def generate_share_code() -> str:
    """Generate an 8-character URL-safe share code."""
    return "".join(secrets.choice(_SHARE_ALPHABET) for _ in range(8))


@router.post("/journeys/share", response_model=ShareJourneyResponse)
def post_journeys_share(
    body: ShareJourneyRequest,
    request: Request,
    conn: Annotated[Connection, Depends(db_session)],
) -> ShareJourneyResponse:
    snapshot = body.journey_snapshot
    if snapshot is None and body.search_id and body.journey_id:
        _, snapshot_cache = ensure_journey_caches(request.app)
        cached = snapshot_cache.get(body.search_id)
        if cached is not None:
            for journey in cached.journeys:
                if journey.id == body.journey_id:
                    snapshot = journey.model_dump(by_alias=True)
                    break

    if snapshot is None:
        raise HTTPException(
            status_code=422,
            detail={
                "code": "invalid_share_payload",
                "message": "Provide journey_snapshot or valid search_id and journey_id",
            },
        )

    code = ""
    for _ in range(5):
        candidate = generate_share_code()
        exists = conn.execute(
            "SELECT 1 FROM shared_journeys WHERE code = %s",
            (candidate,),
        ).fetchone()
        if exists is None:
            code = candidate
            break
    if not code:
        code = generate_share_code()

    with conn.transaction():
        conn.execute(
            """
            INSERT INTO shared_journeys (code, journey_snapshot)
            VALUES (%s, %s::jsonb)
            """,
            (code, json.dumps(snapshot)),
        )

    return ShareJourneyResponse(code=code, url=f"/s/{code}")


@router.get("/s/{code}", response_model=SharedJourneyResponse)
def get_shared_journey(
    code: str,
    conn: Annotated[Connection, Depends(db_session)],
) -> SharedJourneyResponse:
    row = conn.execute(
        """
        SELECT code, journey_snapshot, created_at
        FROM shared_journeys
        WHERE code = %s
          AND (expires_at IS NULL OR expires_at > now())
        """,
        (code,),
    ).fetchone()
    if row is None:
        raise HTTPException(
            status_code=404,
            detail={"code": "not_found", "message": "Shared journey not found"},
        )
    return SharedJourneyResponse(
        code=str(row["code"]),
        journey_snapshot=dict(row["journey_snapshot"]),
        created_at=format_iso(row["created_at"]) or "",
    )


def _row_to_route_page(row: dict[str, Any]) -> RoutePageSummary:
    return RoutePageSummary(
        slug=str(row["slug"]),
        from_stop=str(row["from_stop"]),
        to_stop=str(row["to_stop"]),
        from_name=str(row["from_name"]),
        from_name_bn=row.get("from_name_bn"),
        to_name=str(row["to_name"]),
        to_name_bn=row.get("to_name_bn"),
        title=str(row["title"]),
        title_bn=row.get("title_bn"),
        intro=row.get("intro"),
        intro_bn=row.get("intro_bn"),
    )


@router.get("/route-pages", response_model=RoutePagesResponse)
def get_route_pages(
    conn: Annotated[Connection, Depends(db_session)],
) -> RoutePagesResponse:
    rows = conn.execute(
        """
        SELECT
            rp.slug,
            rp.from_stop::text AS from_stop,
            rp.to_stop::text AS to_stop,
            fs.name AS from_name,
            fs.name_bn AS from_name_bn,
            ts.name AS to_name,
            ts.name_bn AS to_name_bn,
            rp.title,
            rp.title_bn,
            rp.intro,
            rp.intro_bn
        FROM route_pages rp
        JOIN stops fs ON fs.id = rp.from_stop
        JOIN stops ts ON ts.id = rp.to_stop
        ORDER BY rp.slug ASC
        """
    ).fetchall()
    return RoutePagesResponse(route_pages=[_row_to_route_page(r) for r in rows])


@router.get("/route-pages/{slug}", response_model=RoutePageDetailResponse)
def get_route_page_detail(
    slug: str,
    request: Request,
    conn: Annotated[Connection, Depends(db_session)],
    lang: Annotated[Lang, Query()] = "en",
) -> RoutePageDetailResponse:
    row = conn.execute(
        """
        SELECT
            rp.slug,
            rp.from_stop::text AS from_stop,
            rp.to_stop::text AS to_stop,
            fs.name AS from_name,
            fs.name_bn AS from_name_bn,
            ts.name AS to_name,
            ts.name_bn AS to_name_bn,
            rp.title,
            rp.title_bn,
            rp.intro,
            rp.intro_bn
        FROM route_pages rp
        JOIN stops fs ON fs.id = rp.from_stop
        JOIN stops ts ON ts.id = rp.to_stop
        WHERE rp.slug = %s
        """,
        (slug,),
    ).fetchone()
    if row is None:
        raise HTTPException(
            status_code=404,
            detail={"code": "not_found", "message": "Route page not found"},
        )

    summary = _row_to_route_page(row)
    graph = get_cached_graph(request.app, conn)
    search_req = SearchRequest(
        origin=StopPoint(stop_id=summary.from_stop),
        destination=StopPoint(stop_id=summary.to_stop),
        preference="cheapest",
        group_size=1,
        lang=lang,
    )
    use_db_snap = getattr(request.app.state, "use_db_snapping", True)
    journeys = find_journeys(graph, search_req, conn=conn if use_db_snap else None)
    notice: str | None = None
    if journeys:
        journeys = [_attach_booking_links(j) for j in journeys]
        if all(j.fare.confidence in {"unverified", "early"} for j in journeys):
            notice = THIN_DATA_NOTICE
    elif summary.from_stop in graph.stops and summary.to_stop in graph.stops:
        origin_ref, origin_region = _resolve_stop_ref_and_region(
            graph, search_req.origin, summary.from_name, lang
        )
        dest_ref, _ = _resolve_stop_ref_and_region(
            graph, search_req.destination, summary.to_name, lang
        )
        baseline = build_baseline_journey(
            conn,
            origin_ref=origin_ref,
            dest_ref=dest_ref,
            origin_region=origin_region,
            group_size=1,
            ors_api_key=getattr(request.app.state.settings, "ors_api_key", ""),
        )
        journeys = [baseline]
        notice = baseline.notice

    return RoutePageDetailResponse(route_page=summary, journeys=journeys, notice=notice)
