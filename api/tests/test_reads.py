from datetime import UTC, datetime
from difflib import SequenceMatcher
from math import atan2, cos, radians, sin, sqrt
from typing import Any
from uuid import uuid4

import httpx
import pytest

from app.core.config import Settings
from app.db.pool import db_session
from app.main import create_app
from app.services.geocoding import autocomplete_places, clear_photon_cache


def _haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371000.0
    p1, p2 = radians(lat1), radians(lat2)
    dp = radians(lat2 - lat1)
    dl = radians(lng2 - lng1)
    a = sin(dp / 2) ** 2 + cos(p1) * cos(p2) * sin(dl / 2) ** 2
    return 2 * r * atan2(sqrt(a), sqrt(1 - a))


class _FakeResult:
    def __init__(self, rows: list[dict[str, Any]]) -> None:
        self._rows = rows

    def fetchall(self) -> list[dict[str, Any]]:
        return self._rows

    def fetchone(self) -> dict[str, Any] | None:
        return self._rows[0] if self._rows else None


class _FakeReadConn:
    """In-memory stub simulating PostGIS/pg_trgm read queries."""

    def __init__(self) -> None:
        self.sealdah_id = "11111111-1111-1111-1111-111111111111"
        self.toto_id = "22222222-2222-2222-2222-222222222222"
        self.leg_id = "33333333-3333-3333-3333-333333333333"
        self.stops = [
            {
                "id": self.sealdah_id,
                "name": "Sealdah Station",
                "name_bn": "শিয়ালদহ স্টেশন",
                "aliases": ["Sealdah", "Sealdaha"],
                "search_text": "sealdah station শিয়ালদহ স্টেশন sealdah sealdaha",
                "type": "station",
                "lat": 22.5697,
                "lng": 88.3704,
                "landmark_hint": "Main entrance faces the flyover",
                "landmark_hint_bn": "মূল গেট ফ্লাইওভারের দিকে",
                "photo_urls": [],
                "zone": "kolkata",
                "region_code": "WB",
                "last_verified_at": datetime(2026, 12, 14, tzinfo=UTC),
            },
            {
                "id": self.toto_id,
                "name": "Example Toto Stand",
                "name_bn": "উদাহরণ টোটো স্ট্যান্ড",
                "aliases": ["Example Stand"],
                "search_text": "example toto stand উদাহরণ টোটো স্ট্যান্ড example stand",
                "type": "toto_stand",
                "lat": 22.5715,
                "lng": 88.3742,
                "landmark_hint": "Opposite main exit",
                "landmark_hint_bn": "প্রধান গেটের বিপরীতে",
                "photo_urls": [],
                "zone": "kolkata",
                "region_code": "WB",
                "last_verified_at": datetime(2026, 12, 14, tzinfo=UTC),
            },
        ]

    def execute(self, sql: str, params: tuple[Any, ...] = ()) -> _FakeResult:
        normalized = " ".join(sql.split())

        if "similarity(search_text" in normalized:
            query = str(params[2]).lower()
            scored: list[tuple[int, float, dict[str, Any]]] = []
            for stop in self.stops:
                prefix = (
                    stop["name"].lower().startswith(query)
                    or stop["search_text"].startswith(query)
                )
                sim = max(
                    SequenceMatcher(None, query, token).ratio()
                    for token in stop["search_text"].split()
                )
                if prefix or sim >= 0.65:
                    scored.append((0 if prefix else 1, -sim, stop))
            scored.sort(key=lambda item: (item[0], item[1]))
            return _FakeResult([item[2] for item in scored[: int(params[6])]])

        if "ST_DWithin(" in normalized:
            lng, lat = float(params[0]), float(params[1])
            radius = float(params[4])
            stop_type = params[5]
            found = []
            for stop in self.stops:
                if stop_type is not None and stop["type"] != stop_type:
                    continue
                dist = _haversine_m(lat, lng, stop["lat"], stop["lng"])
                if dist <= radius:
                    found.append({**stop, "distance_m": dist})
            found.sort(key=lambda row: row["distance_m"])
            return _FakeResult(found[: int(params[7])])

        if "FROM stops WHERE id = %s" in normalized:
            target = str(params[0])
            for stop in self.stops:
                if stop["id"] == target:
                    return _FakeResult([stop])
            return _FakeResult([])

        if "FROM legs l JOIN stops ts" in normalized:
            if str(params[0]) != self.sealdah_id:
                return _FakeResult([])
            return _FakeResult(
                [
                    {
                        "id": self.leg_id,
                        "mode": "toto",
                        "operator": None,
                        "vehicle_type": "toto",
                        "fare_basis": "per_person",
                        "fare_type": "negotiated",
                        "official_fare": None,
                        "seed_fare_low": 10,
                        "seed_fare_high": 15,
                        "typical_minutes": 10,
                        "distance_km": 1.5,
                        "reliability": 0.8,
                        "last_verified_at": datetime(2026, 12, 14, tzinfo=UTC),
                        "to_id": self.toto_id,
                        "to_name": "Example Toto Stand",
                        "to_name_bn": "উদাহরণ টোটো স্ট্যান্ড",
                        "to_lat": 22.5715,
                        "to_lng": 88.3742,
                        "to_landmark_hint": "Opposite main exit",
                        "to_landmark_hint_bn": "প্রধান গেটের বিপরীতে",
                        "lf_median": None,
                        "lf_low": None,
                        "lf_high": None,
                        "lf_n_reports": 0,
                        "lf_confidence": None,
                        "lf_possible_change": False,
                        "ls_schedule_type": "fills_up",
                        "ls_params": {"first": "05:30", "last": "22:00"},
                    }
                ]
            )

        if "FROM fare_observations fo" in normalized:
            return _FakeResult([])

        if "FROM legs l JOIN stops fs" in normalized:
            if str(params[0]) != self.leg_id:
                return _FakeResult([])
            return _FakeResult(
                [
                    {
                        "id": self.leg_id,
                        "mode": "toto",
                        "operator": None,
                        "vehicle_type": "toto",
                        "fare_basis": "per_person",
                        "fare_type": "negotiated",
                        "official_fare": None,
                        "seed_fare_low": 10,
                        "seed_fare_high": 15,
                        "typical_minutes": 10,
                        "distance_km": 1.5,
                        "reliability": 0.8,
                        "directions": [
                            {"en": "Exit by main gate", "bn": "প্রধান গেট দিয়ে বের হন"}
                        ],
                        "notes": None,
                        "last_verified_at": datetime(2026, 12, 14, tzinfo=UTC),
                        "from_id": self.sealdah_id,
                        "from_name": "Sealdah Station",
                        "from_name_bn": "শিয়ালদহ স্টেশন",
                        "from_lat": 22.5697,
                        "from_lng": 88.3704,
                        "from_landmark_hint": "Main entrance faces the flyover",
                        "from_landmark_hint_bn": "মূল গেট ফ্লাইওভারের দিকে",
                        "to_id": self.toto_id,
                        "to_name": "Example Toto Stand",
                        "to_name_bn": "উদাহরণ টোটো স্ট্যান্ড",
                        "to_lat": 22.5715,
                        "to_lng": 88.3742,
                        "to_landmark_hint": "Opposite main exit",
                        "to_landmark_hint_bn": "প্রধান গেটের বিপরীতে",
                        "lf_median": 12,
                        "lf_low": 10,
                        "lf_high": 15,
                        "lf_n_reports": 4,
                        "lf_confidence": "good",
                        "lf_possible_change": False,
                        "ls_schedule_type": "fills_up",
                        "ls_params": {"first": "05:30"},
                    }
                ]
            )

        if "FROM fare_observations WHERE leg_id = %s" in normalized:
            return _FakeResult(
                [
                    {
                        "id": "44444444-4444-4444-4444-444444444444",
                        "leg_id": self.leg_id,
                        "amount": 12,
                        "fare_basis": "per_person",
                        "vehicle_type": "toto",
                        "time_band": "morning",
                        "traveled_at": datetime(2026, 12, 14, 8, 30, tzinfo=UTC),
                        "source": "community",
                    }
                ]
            )

        if "GROUP BY s.id ORDER BY outgoing_leg_count" in normalized:
            return _FakeResult([{**self.stops[0], "outgoing_leg_count": 1}])

        if "AS stops_count" in normalized:
            return _FakeResult(
                [
                    {
                        "stops_count": 2,
                        "legs_count": 1,
                        "fare_observations_count": 1,
                        "route_pages_count": 1,
                    }
                ]
            )

        if "GROUP BY 1" in normalized:
            return _FakeResult([{"confidence": "good", "cnt": 1}])

        return _FakeResult([])


@pytest.fixture()
def api_app():  # type: ignore[no-untyped-def]
    clear_photon_cache()
    app = create_app(Settings())
    conn = _FakeReadConn()
    app.dependency_overrides[db_session] = lambda: conn
    yield app, conn
    app.dependency_overrides.clear()
    clear_photon_cache()


@pytest.mark.anyio
async def test_autocomplete_trigram_misspelling_and_bengali(api_app) -> None:  # type: ignore[no-untyped-def]
    app, _ = api_app
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        resp = await client.get(
            "/api/v1/places/autocomplete",
            params={"q": "sealdha", "lang": "bn"},
        )

    assert resp.status_code == 200
    items = resp.json()["results"]
    assert len(items) == 1
    assert items[0]["kind"] == "stop"
    assert items[0]["name"] == "Sealdah Station"
    assert items[0]["name_bn"] == "শিয়ালদহ স্টেশন"
    assert items[0]["landmark_hint"] == "মূল গেট ফ্লাইওভারের দিকে"


@pytest.mark.anyio
async def test_stops_near_ordering(api_app) -> None:  # type: ignore[no-untyped-def]
    app, _ = api_app
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        resp = await client.get(
            "/api/v1/stops",
            params={"near": "22.5712,88.3738", "radius": "1000"},
        )

    assert resp.status_code == 200
    stops = resp.json()["stops"]
    assert len(stops) == 2
    assert stops[0]["name"] == "Example Toto Stand"
    assert stops[1]["name"] == "Sealdah Station"
    assert stops[0]["distance_m"] < stops[1]["distance_m"]


@pytest.mark.anyio
async def test_stop_detail_with_no_photos(api_app) -> None:  # type: ignore[no-untyped-def]
    app, conn = api_app
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        resp = await client.get(f"/api/v1/stops/{conn.sealdah_id}")

    assert resp.status_code == 200
    body = resp.json()
    assert body["photo_urls"] == []
    assert len(body["outgoing_legs"]) == 1
    assert body["outgoing_legs"][0]["fare"]["confidence"] == "unverified"


@pytest.mark.anyio
async def test_unknown_stop_and_leg_return_standard_404(api_app) -> None:  # type: ignore[no-untyped-def]
    app, _ = api_app
    missing_id = str(uuid4())
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        stop_resp = await client.get(f"/api/v1/stops/{missing_id}")
        leg_resp = await client.get(f"/api/v1/legs/{missing_id}")

    assert stop_resp.status_code == 404
    assert stop_resp.json()["error"]["code"] == "not_found"
    assert leg_resp.status_code == 404
    assert leg_resp.json()["error"]["code"] == "not_found"


@pytest.mark.anyio
async def test_leg_detail_hubs_and_coverage(api_app) -> None:  # type: ignore[no-untyped-def]
    app, conn = api_app
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        leg_resp = await client.get(f"/api/v1/legs/{conn.leg_id}", params={"lang": "bn"})
        hubs_resp = await client.get("/api/v1/hubs")
        cov_resp = await client.get("/api/v1/coverage")

    assert leg_resp.status_code == 200
    assert leg_resp.json()["directions"] == ["প্রধান গেট দিয়ে বের হন"]
    assert leg_resp.json()["fare"]["confidence"] == "good"

    assert hubs_resp.status_code == 200
    assert hubs_resp.json()["hubs"][0]["outgoing_leg_count"] == 1

    assert cov_resp.status_code == 200
    assert cov_resp.json()["confidence_mix"]["good"] == 1


def test_photon_fallback_india_filter_and_cache() -> None:
    clear_photon_cache()
    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(
            200,
            json={
                "features": [
                    {
                        "geometry": {"coordinates": [88.36, 22.57]},
                        "properties": {
                            "name": "Salt Lake Sector V",
                            "city": "Kolkata",
                            "countrycode": "IN",
                        },
                    },
                    {
                        "geometry": {"coordinates": [13.4, 52.5]},
                        "properties": {
                            "name": "Berlin Place",
                            "countrycode": "DE",
                        },
                    },
                ]
            },
        )

    transport = httpx.MockTransport(handler)
    with httpx.Client(transport=transport) as http_client:
        conn = _FakeReadConn()
        first = autocomplete_places(
            conn,  # type: ignore[arg-type]
            query="sector v",
            lang="en",
            photon_url="https://photon.example",
            http_client=http_client,
        )
        second = autocomplete_places(
            conn,  # type: ignore[arg-type]
            query="sector v",
            lang="en",
            photon_url="https://photon.example",
            http_client=http_client,
        )

    assert calls == 1
    assert len(first) == 1
    assert first[0].kind == "place"
    assert first[0].name == "Salt Lake Sector V"
    assert second == first
    clear_photon_cache()
