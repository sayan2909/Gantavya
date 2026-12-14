from dataclasses import dataclass
from itertools import islice
from math import atan2, cos, radians, sin, sqrt
from typing import Any

import networkx as nx
from psycopg import Connection

from app.db.queries import reads as read_queries
from app.routers._mappers import build_leg_fare, build_stop_ref, localize_directions
from app.schemas.common import Confidence, Lang, LegFare, StopRef
from app.schemas.journeys import (
    CoordPoint,
    Journey,
    JourneyFare,
    JourneyLeg,
    Preference,
    SearchRequest,
    StopPoint,
)

WALK_M_PER_MIN = 75.0
DETOUR = 1.3
SNAP_RADIUS_M = 800.0
SNAP_K = 5
TRANSFER_PENALTY_MIN = 8.0
TRANSFER_PENALTY_COMFORTABLE_MIN = 15.0
K_CANDIDATES = 6
MAX_TRANSFERS = 3

LAMBDA_BY_PREF: dict[Preference, float] = {
    "cheapest": 1.5,
    "fastest": 0.05,
    "comfortable": 0.3,
}

SCORE_WEIGHTS: dict[Preference, tuple[float, float, float, float]] = {
    "cheapest": (0.55, 0.25, 0.10, 0.10),
    "fastest": (0.10, 0.60, 0.15, 0.15),
    "comfortable": (0.15, 0.25, 0.40, 0.20),
}

TICKET_MODES = frozenset({"metro", "local_train", "train", "tram", "flight", "city_bus"})
CONFIDENCE_RANK: dict[Confidence, int] = {
    "unverified": 0,
    "early": 1,
    "good": 2,
    "strong": 3,
    "official": 4,
}


@dataclass
class TransportGraph:
    """In-memory subdivided transport DiGraph plus stop and leg metadata."""

    graph: nx.DiGraph
    stops: dict[str, dict[str, Any]]
    legs: dict[str, dict[str, Any]]


def haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Compute great-circle distance in meters."""
    r = 6371000.0
    p1, p2 = radians(lat1), radians(lat2)
    dp = radians(lat2 - lat1)
    dl = radians(lng2 - lng1)
    a = sin(dp / 2.0) ** 2 + cos(p1) * cos(p2) * sin(dl / 2.0) ** 2
    return 2.0 * r * atan2(sqrt(a), sqrt(1.0 - a))


def compute_wait_minutes(row: dict[str, Any]) -> int:
    """Compute wait minutes when boarding a leg per section 8.2."""
    sched_type = row.get("ls_schedule_type")
    params = row.get("ls_params") or {}
    mode = str(row["mode"])

    if sched_type == "frequency":
        interval = params.get("interval_min")
        if interval is not None:
            return max(0, round(float(interval) / 2.0))
    if sched_type == "fills_up":
        median_wait = row.get("lf_median_wait_min")
        if median_wait is not None:
            return max(0, round(float(median_wait)))
        return 12
    if sched_type == "on_demand":
        return 5
    if mode == "metro":
        return 6
    if mode == "local_train":
        return 10
    return 0


def _build_schedule_note(row: dict[str, Any]) -> str | None:
    sched_type = row.get("ls_schedule_type")
    if not sched_type:
        return None
    params = row.get("ls_params") or {}
    parts = [str(sched_type)]
    if params.get("interval_min") is not None:
        parts.append(f"every {params['interval_min']} min")
    if params.get("first") and params.get("last"):
        parts.append(f"{params['first']}-{params['last']}")
    return " · ".join(parts)


def build_graph_from_data(
    stops: list[dict[str, Any]],
    legs: list[dict[str, Any]],
    transfers: list[dict[str, Any]],
) -> TransportGraph:
    """Build a subdivided DiGraph (stop -> leg-node -> stop) from stop, leg, transfer rows."""
    g = nx.DiGraph()
    stops_map: dict[str, dict[str, Any]] = {}
    legs_map: dict[str, dict[str, Any]] = {}

    for stop in stops:
        sid = str(stop["id"])
        stops_map[sid] = stop
        g.add_node(f"stop:{sid}", kind="stop", stop_id=sid)

    for leg in legs:
        from_id = str(leg["from_stop"])
        to_id = str(leg["to_stop"])
        if from_id not in stops_map or to_id not in stops_map:
            continue
        lid = str(leg["id"])
        leg_fare = build_leg_fare(leg)
        wait_min = compute_wait_minutes(leg)
        legs_map[lid] = leg
        leg_node = f"leg:{lid}"

        g.add_node(leg_node, kind="leg", leg_id=lid)
        g.add_edge(
            f"stop:{from_id}",
            leg_node,
            kind="board",
            leg_id=lid,
            mode=str(leg["mode"]),
            typical_minutes=int(leg["typical_minutes"]),
            wait_minutes=wait_min,
            leg_fare=leg_fare,
        )
        g.add_edge(
            leg_node,
            f"stop:{to_id}",
            kind="alight",
            leg_id=lid,
            mode=str(leg["mode"]),
        )

    for transfer in transfers:
        from_id = str(transfer["from_stop"])
        to_id = str(transfer["to_stop"])
        if from_id not in stops_map or to_id not in stops_map:
            continue
        g.add_edge(
            f"stop:{from_id}",
            f"stop:{to_id}",
            kind="transfer",
            mode="walk",
            walk_minutes=int(transfer["walk_minutes"]),
            step_free=bool(transfer.get("step_free", False)),
            directions=transfer.get("directions") or [],
        )

    return TransportGraph(graph=g, stops=stops_map, legs=legs_map)


def build_graph(conn: Connection) -> TransportGraph:
    """Load verified stops, legs, fares, schedules, and transfers into memory."""
    stops = conn.execute(
        """
        SELECT
            id::text AS id,
            name,
            name_bn,
            ST_Y(location::geometry) AS lat,
            ST_X(location::geometry) AS lng,
            landmark_hint,
            landmark_hint_bn,
            photo_urls,
            region_code
        FROM stops
        WHERE status = 'verified'
        """
    ).fetchall()

    legs = conn.execute(
        """
        SELECT
            l.id::text AS id,
            l.from_stop::text AS from_stop,
            l.to_stop::text AS to_stop,
            l.mode,
            l.operator,
            l.vehicle_type,
            l.fare_basis,
            l.fare_type,
            l.official_fare,
            l.seed_fare_low,
            l.seed_fare_high,
            l.typical_minutes,
            l.distance_km,
            l.reliability,
            l.directions,
            l.notes,
            l.last_verified_at,
            lf.median AS lf_median,
            lf.low AS lf_low,
            lf.high AS lf_high,
            lf.n_reports AS lf_n_reports,
            lf.confidence AS lf_confidence,
            lf.possible_change AS lf_possible_change,
            lf.median_wait_min AS lf_median_wait_min,
            ls.schedule_type AS ls_schedule_type,
            ls.params AS ls_params
        FROM legs l
        LEFT JOIN leg_fares lf ON lf.leg_id = l.id
        LEFT JOIN leg_schedules ls ON ls.leg_id = l.id
        WHERE l.status = 'verified'
        """
    ).fetchall()

    transfers = conn.execute(
        """
        SELECT
            from_stop::text AS from_stop,
            to_stop::text AS to_stop,
            walk_minutes,
            step_free,
            directions
        FROM transfers
        """
    ).fetchall()

    return build_graph_from_data(stops, legs, transfers)


def _snap_point(
    graph: TransportGraph,
    point: CoordPoint | StopPoint,
    conn: Connection | None,
) -> list[tuple[str, float]]:
    """Return list of (stop_id, walk_minutes_float) within SNAP_RADIUS_M."""
    if isinstance(point, StopPoint):
        return [(point.stop_id, 0.0)] if point.stop_id in graph.stops else []

    if conn is not None:
        near_rows = read_queries.find_near_stops(
            conn,
            lat=point.lat,
            lng=point.lng,
            radius_m=SNAP_RADIUS_M,
            limit=SNAP_K,
        )
        snapped: list[tuple[str, float]] = []
        for row in near_rows:
            sid = str(row["id"])
            if sid in graph.stops:
                walk_min = (float(row["distance_m"]) * DETOUR) / WALK_M_PER_MIN
                snapped.append((sid, walk_min))
        return snapped

    distances: list[tuple[float, str]] = []
    for sid, stop in graph.stops.items():
        dist_m = haversine_m(point.lat, point.lng, float(stop["lat"]), float(stop["lng"]))
        if dist_m <= SNAP_RADIUS_M:
            distances.append((dist_m, sid))
    distances.sort(key=lambda item: item[0])
    return [(sid, (dist_m * DETOUR) / WALK_M_PER_MIN) for dist_m, sid in distances[:SNAP_K]]


def _virtual_coord_ref(point: CoordPoint, label: str) -> StopRef:
    return StopRef(
        id=None,
        name=label,
        name_bn=None,
        lat=point.lat,
        lng=point.lng,
        landmark_hint=None,
    )


def _per_person_fare_tuple(
    fare: LegFare,
    group_size: int,
) -> tuple[float | None, float | None, float | None]:
    divisor = float(group_size) if fare.basis == "per_vehicle" else 1.0
    med = round(fare.median / divisor, 2) if fare.median is not None else None
    low = round(fare.low / divisor, 2) if fare.low is not None else None
    high = round(fare.high / divisor, 2) if fare.high is not None else None
    return med, low, high


def _path_to_journey(
    graph: TransportGraph,
    path: list[str],
    *,
    request: SearchRequest,
    origin_coord: CoordPoint | None,
    dest_coord: CoordPoint | None,
    work_graph: nx.DiGraph,
) -> tuple[Journey, tuple[str, ...]] | None:
    lang: Lang = request.lang
    journey_legs: list[JourneyLeg] = []
    transit_leg_count = 0
    reliabilities: list[float] = []
    leg_sig: list[str] = []

    idx = 0
    while idx < len(path) - 1:
        u = path[idx]
        v = path[idx + 1]
        edge = work_graph.get_edge_data(u, v) or {}
        kind = edge.get("kind")

        if kind == "virtual_walk":
            minutes = max(1, round(float(edge["walk_minutes"])))
            if u == "__origin__":
                assert origin_coord is not None
                to_stop = graph.stops[v.split(":", 1)[1]]
                from_ref = _virtual_coord_ref(origin_coord, "Origin")
                to_ref = build_stop_ref(to_stop, lang=lang)
            else:
                assert dest_coord is not None
                from_stop = graph.stops[u.split(":", 1)[1]]
                from_ref = build_stop_ref(from_stop, lang=lang)
                to_ref = _virtual_coord_ref(dest_coord, "Destination")
            journey_legs.append(
                JourneyLeg(
                    leg_id=None,
                    mode="walk",
                    from_stop=from_ref,
                    to_stop=to_ref,
                    minutes=minutes,
                    wait_minutes=0,
                    fare=None,
                    schedule_note=None,
                    directions=[],
                    photo_url=None,
                )
            )
            idx += 1
            continue

        if kind == "transfer":
            from_stop = graph.stops[u.split(":", 1)[1]]
            to_stop = graph.stops[v.split(":", 1)[1]]
            journey_legs.append(
                JourneyLeg(
                    leg_id=None,
                    mode="walk",
                    from_stop=build_stop_ref(from_stop, lang=lang),
                    to_stop=build_stop_ref(to_stop, lang=lang),
                    minutes=max(1, int(edge["walk_minutes"])),
                    wait_minutes=0,
                    fare=None,
                    schedule_note="step-free" if edge.get("step_free") else None,
                    directions=localize_directions(edge.get("directions"), lang),
                    photo_url=None,
                )
            )
            leg_sig.append(f"walk:{u}->{v}")
            idx += 1
            continue

        if kind == "board":
            leg_id = str(edge["leg_id"])
            leg_row = graph.legs[leg_id]
            w = path[idx + 2]
            from_stop = graph.stops[u.split(":", 1)[1]]
            to_stop = graph.stops[w.split(":", 1)[1]]
            leg_fare: LegFare | None = edge.get("leg_fare")
            photos = from_stop.get("photo_urls") or []
            journey_legs.append(
                JourneyLeg(
                    leg_id=leg_id,
                    mode=str(leg_row["mode"]),
                    from_stop=build_stop_ref(from_stop, lang=lang),
                    to_stop=build_stop_ref(to_stop, lang=lang),
                    minutes=int(leg_row["typical_minutes"]),
                    wait_minutes=int(edge["wait_minutes"]),
                    fare=leg_fare,
                    schedule_note=_build_schedule_note(leg_row),
                    directions=localize_directions(leg_row.get("directions"), lang),
                    photo_url=str(photos[0]) if photos else None,
                )
            )
            transit_leg_count += 1
            reliabilities.append(float(leg_row["reliability"]))
            leg_sig.append(leg_id)
            idx += 2
            continue

        idx += 1

    if not journey_legs:
        return None

    transfers = max(0, transit_leg_count - 1)
    if transfers > request.max_transfers:
        return None

    avoid_set = set(request.avoid_modes)
    if any(leg.mode in avoid_set for leg in journey_legs):
        return None

    total_minutes = sum(leg.minutes + leg.wait_minutes for leg in journey_legs)
    wait_minutes = sum(leg.wait_minutes for leg in journey_legs)

    ticket_sum = 0.0
    true_sum = 0.0
    low_sum = 0.0
    high_sum = 0.0
    has_fare = False
    has_low_high = True
    min_conf_rank = CONFIDENCE_RANK["official"]
    lowest_conf: Confidence = "official"

    for leg in journey_legs:
        if leg.fare is None:
            continue
        has_fare = True
        pp_med, pp_low, pp_high = _per_person_fare_tuple(leg.fare, request.group_size)
        if pp_med is not None:
            true_sum += pp_med
            if leg.mode in TICKET_MODES:
                ticket_sum += pp_med
        if pp_low is not None and pp_high is not None:
            low_sum += pp_low
            high_sum += pp_high
        else:
            has_low_high = False
        rank = CONFIDENCE_RANK[leg.fare.confidence]
        if rank < min_conf_rank:
            min_conf_rank = rank
            lowest_conf = leg.fare.confidence

    if not has_fare:
        journey_fare = JourneyFare(
            ticket_total=None,
            true_cost=None,
            low=None,
            high=None,
            confidence="unverified",
        )
    else:
        journey_fare = JourneyFare(
            ticket_total=round(ticket_sum, 2),
            true_cost=round(true_sum, 2),
            low=round(low_sum, 2) if has_low_high else None,
            high=round(high_sum, 2) if has_low_high else None,
            confidence=lowest_conf,
        )

    reliability = 1.0
    for r in reliabilities:
        reliability *= r

    sig_tuple = tuple(leg_sig)
    journey = Journey(
        id=f"j-{'-'.join(sig_tuple)[:40]}",
        label=None,
        tier=1,
        total_minutes=total_minutes,
        wait_minutes=wait_minutes,
        transfers=transfers,
        fare=journey_fare,
        reliability=round(reliability, 3),
        legs=journey_legs,
        booking_links=[],
        notice=None,
    )
    return journey, sig_tuple


def _normalize(val: float, min_val: float, max_val: float) -> float:
    if max_val <= min_val:
        return 0.0
    return (val - min_val) / (max_val - min_val)


def find_journeys(
    graph: TransportGraph,
    request: SearchRequest,
    conn: Connection | None = None,
) -> list[Journey]:
    """Find and rank up to 5 journeys per section 8.2 and 8.3."""
    if isinstance(request.origin, StopPoint) and isinstance(request.destination, StopPoint):
        if request.origin.stop_id == request.destination.stop_id:
            return []

    origin_snaps = _snap_point(graph, request.origin, conn)
    dest_snaps = _snap_point(graph, request.destination, conn)
    if not origin_snaps or not dest_snaps:
        return []

    work_graph = graph.graph.copy()
    origin_coord = request.origin if isinstance(request.origin, CoordPoint) else None
    dest_coord = request.destination if isinstance(request.destination, CoordPoint) else None

    if origin_coord is not None:
        start_node = "__origin__"
        work_graph.add_node(start_node, kind="virtual")
        for sid, walk_min in origin_snaps:
            work_graph.add_edge(
                start_node,
                f"stop:{sid}",
                kind="virtual_walk",
                mode="walk",
                walk_minutes=walk_min,
            )
    else:
        start_node = f"stop:{origin_snaps[0][0]}"

    if dest_coord is not None:
        end_node = "__dest__"
        work_graph.add_node(end_node, kind="virtual")
        for sid, walk_min in dest_snaps:
            work_graph.add_edge(
                f"stop:{sid}",
                end_node,
                kind="virtual_walk",
                mode="walk",
                walk_minutes=walk_min,
            )
    else:
        end_node = f"stop:{dest_snaps[0][0]}"

    avoid_set = set(request.avoid_modes)
    candidates_by_sig: dict[tuple[str, ...], Journey] = {}

    for pref in ("cheapest", "fastest", "comfortable"):
        lam = LAMBDA_BY_PREF[pref]
        penalty = (
            TRANSFER_PENALTY_COMFORTABLE_MIN if pref == "comfortable" else TRANSFER_PENALTY_MIN
        )

        def weight_fn(
            u: str,
            v: str,
            attrs: dict[str, Any],
            *,
            _lam: float = lam,
            _penalty: float = penalty,
        ) -> float | None:
            if attrs.get("mode") in avoid_set:
                return None
            kind = attrs.get("kind")
            if kind == "board":
                leg_fare: LegFare | None = attrs.get("leg_fare")
                pp_fare = 0.0
                if leg_fare is not None and leg_fare.median is not None:
                    divisor = float(request.group_size) if leg_fare.basis == "per_vehicle" else 1.0
                    pp_fare = float(leg_fare.median) / divisor
                return (
                    float(attrs["typical_minutes"])
                    + float(attrs["wait_minutes"])
                    + _lam * pp_fare
                    + _penalty
                )
            if kind == "alight":
                return 0.0
            if kind in {"transfer", "virtual_walk"}:
                return max(0.0, float(attrs["walk_minutes"]))
            return 0.0

        try:
            paths = islice(
                nx.shortest_simple_paths(work_graph, start_node, end_node, weight=weight_fn),
                K_CANDIDATES,
            )
            for path in paths:
                built = _path_to_journey(
                    graph,
                    path,
                    request=request,
                    origin_coord=origin_coord,
                    dest_coord=dest_coord,
                    work_graph=work_graph,
                )
                if built is None:
                    continue
                journey, sig = built
                if sig not in candidates_by_sig:
                    candidates_by_sig[sig] = journey
        except (nx.NetworkXNoPath, nx.NodeNotFound):
            continue

    candidates = list(candidates_by_sig.values())
    if not candidates:
        return []

    prices = [c.fare.true_cost if c.fare.true_cost is not None else 0.0 for c in candidates]
    times = [float(c.total_minutes) for c in candidates]
    transfers_list = [float(c.transfers) for c in candidates]
    unrels = [1.0 - c.reliability for c in candidates]

    p_min, p_max = min(prices), max(prices)
    t_min, t_max = min(times), max(times)
    x_min, x_max = min(transfers_list), max(transfers_list)
    u_min, u_max = min(unrels), max(unrels)

    scores: dict[int, dict[Preference, float]] = {}
    for idx in range(len(candidates)):
        np = _normalize(prices[idx], p_min, p_max)
        nt = _normalize(times[idx], t_min, t_max)
        nx_val = _normalize(transfers_list[idx], x_min, x_max)
        nu = _normalize(unrels[idx], u_min, u_max)
        scores[idx] = {
            pref: wp * np + wt * nt + wx * nx_val + wu * nu
            for pref, (wp, wt, wx, wu) in SCORE_WEIGHTS.items()
        }

    cheapest_idx = min(
        range(len(candidates)),
        key=lambda i: (prices[i], times[i], transfers_list[i]),
    )
    fastest_idx = min(
        range(len(candidates)),
        key=lambda i: (times[i], prices[i], transfers_list[i]),
    )
    best_idx = min(
        range(len(candidates)),
        key=lambda i: (scores[i]["comfortable"], times[i], prices[i]),
    )

    labels_by_idx: dict[int, str] = {}
    labels_by_idx[cheapest_idx] = "Cheapest"
    if fastest_idx not in labels_by_idx:
        labels_by_idx[fastest_idx] = "Fastest"
    if best_idx not in labels_by_idx:
        labels_by_idx[best_idx] = "Best overall"

    ordered_by_pref = sorted(
        range(len(candidates)),
        key=lambda i: (scores[i][request.preference], times[i], prices[i]),
    )

    selected_indices: list[int] = []
    for special_idx in (cheapest_idx, fastest_idx, best_idx):
        if special_idx not in selected_indices:
            selected_indices.append(special_idx)
    for idx in ordered_by_pref:
        if len(selected_indices) >= 5:
            break
        if idx not in selected_indices:
            selected_indices.append(idx)

    selected_indices.sort(key=lambda i: (scores[i][request.preference], times[i], prices[i]))

    results: list[Journey] = []
    for idx in selected_indices:
        cand = candidates[idx]
        results.append(
            cand.model_copy(
                update={
                    "id": f"j-{idx + 1}",
                    "label": labels_by_idx.get(idx),
                }
            )
        )
    return results
