from typing import Any

import httpx
from psycopg import Connection

from app.schemas.common import LegFare, StopRef
from app.schemas.journeys import Journey, JourneyFare, JourneyLeg
from app.services.deeplinks import build_booking_links
from app.services.routing import DETOUR, haversine_m

BASELINE_MODES = ("auto", "bike_taxi", "yellow_taxi", "app_cab")
SHORT_DIST_THRESHOLD_KM = 60.0
SPEED_SHORT_KMH = 25.0
SPEED_LONG_KMH = 40.0
BAND_LOW_FACTOR = 0.85
BAND_HIGH_FACTOR = 1.25
BASELINE_NOTICE = (
    "We do not have local transport data for this stretch yet. Add what you know."
)


def _ors_route_distance_minutes(
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
    ors_api_key: str,
    http_client: httpx.Client | None = None,
) -> tuple[float, int] | None:
    if not ors_api_key:
        return None
    url = "https://api.openrouteservice.org/v2/directions/driving-car"
    params = {
        "start": f"{origin_lng},{origin_lat}",
        "end": f"{dest_lng},{dest_lat}",
    }
    headers = {"Authorization": ors_api_key}
    try:
        if http_client is not None:
            resp = http_client.get(url, params=params, headers=headers, timeout=4.0)
        else:
            with httpx.Client(timeout=4.0) as client:
                resp = client.get(url, params=params, headers=headers)
        resp.raise_for_status()
        data = resp.json()
        summary = data["features"][0]["properties"]["summary"]
        dist_km = float(summary["distance"]) / 1000.0
        minutes = max(1, round(float(summary["duration"]) / 60.0))
        return dist_km, minutes
    except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError):
        return None


def estimate_distance_and_minutes(
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
    *,
    ors_api_key: str = "",
    http_client: httpx.Client | None = None,
) -> tuple[float, int]:
    """Estimate road distance (km) and driving minutes via ORS or haversine * 1.3."""
    ors = _ors_route_distance_minutes(
        origin_lat,
        origin_lng,
        dest_lat,
        dest_lng,
        ors_api_key,
        http_client=http_client,
    )
    if ors is not None:
        return ors

    straight_km = haversine_m(origin_lat, origin_lng, dest_lat, dest_lng) / 1000.0
    road_km = straight_km * DETOUR
    speed = SPEED_SHORT_KMH if road_km < SHORT_DIST_THRESHOLD_KM else SPEED_LONG_KMH
    minutes = max(1, round((road_km / speed) * 60.0)) if road_km > 0 else 1
    return round(road_km, 2), minutes


def _fetch_state_rates(conn: Connection, region_code: str) -> dict[str, dict[str, Any]]:
    rows = conn.execute(
        """
        SELECT region_code, mode, base, per_km, min_fare
        FROM state_rates
        WHERE region_code IN (%s, 'IN')
          AND mode = ANY(%s)
        """,
        (region_code.upper(), list(BASELINE_MODES)),
    ).fetchall()
    selected: dict[str, dict[str, Any]] = {}
    for row in rows:
        mode = str(row["mode"])
        if row["region_code"] == region_code.upper() or mode not in selected:
            selected[mode] = row
    return selected


def build_baseline_journey(
    conn: Connection,
    *,
    origin_ref: StopRef,
    dest_ref: StopRef,
    origin_region: str = "IN",
    group_size: int = 1,
    ors_api_key: str = "",
    http_client: httpx.Client | None = None,
) -> Journey:
    """Build a tier 2 (or tier 3 if no rates exist) India-wide baseline journey."""
    distance_km, minutes = estimate_distance_and_minutes(
        origin_ref.lat,
        origin_ref.lng,
        dest_ref.lat,
        dest_ref.lng,
        ors_api_key=ors_api_key,
        http_client=http_client,
    )

    rates = _fetch_state_rates(conn, origin_region)
    legs: list[JourneyLeg] = []
    primary_pp_fares: list[tuple[float, float, float]] = []

    for mode in BASELINE_MODES:
        rate = rates.get(mode)
        if rate is None:
            continue
        raw = max(
            float(rate["min_fare"]),
            float(rate["base"]) + float(rate["per_km"]) * distance_km,
        )
        med = round(raw, 2)
        low = round(raw * BAND_LOW_FACTOR, 2)
        high = round(raw * BAND_HIGH_FACTOR, 2)
        basis = "per_person" if mode == "bike_taxi" else "per_vehicle"
        divisor = float(group_size) if basis == "per_vehicle" else 1.0

        legs.append(
            JourneyLeg(
                leg_id=None,
                mode=mode,
                from_stop=origin_ref,
                to_stop=dest_ref,
                minutes=minutes,
                wait_minutes=5,
                fare=LegFare(
                    median=med,
                    low=low,
                    high=high,
                    basis=basis,
                    type="app_estimate" if mode in {"bike_taxi", "app_cab"} else "negotiated",
                    confidence="unverified",
                    n_reports=0,
                    possible_change=False,
                    last_verified_at=None,
                ),
                schedule_note="estimated alternative",
                directions=[],
                photo_url=None,
            )
        )
        primary_pp_fares.append(
            (
                round(med / divisor, 2),
                round(low / divisor, 2),
                round(high / divisor, 2),
            )
        )

    if legs:
        tier = 2
        pp_med, pp_low, pp_high = min(primary_pp_fares, key=lambda item: item[0])
        journey_fare = JourneyFare(
            ticket_total=0.0,
            true_cost=pp_med,
            low=pp_low,
            high=pp_high,
            confidence="unverified",
        )
    else:
        tier = 3
        legs = [
            JourneyLeg(
                leg_id=None,
                mode="app_cab",
                from_stop=origin_ref,
                to_stop=dest_ref,
                minutes=minutes,
                wait_minutes=5,
                fare=None,
                schedule_note="map estimate only",
                directions=[],
                photo_url=None,
            )
        ]
        journey_fare = JourneyFare(
            ticket_total=None,
            true_cost=None,
            low=None,
            high=None,
            confidence="unverified",
        )

    return Journey(
        id="j-baseline-1",
        label=None,
        tier=tier,
        total_minutes=minutes + 5,
        wait_minutes=5,
        transfers=0,
        fare=journey_fare,
        reliability=0.5,
        legs=legs,
        booking_links=build_booking_links(
            origin_ref.lat,
            origin_ref.lng,
            dest_ref.lat,
            dest_ref.lng,
            distance_km=distance_km,
        ),
        notice=BASELINE_NOTICE,
    )
