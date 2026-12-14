from typing import Any

import httpx
import pytest

from app.core.config import Settings
from app.core.ratelimit import clear_rate_limits
from app.db.pool import db_session
from app.main import create_app
from app.services.baseline import BASELINE_NOTICE
from app.services.deeplinks import build_booking_links, google_maps_transit_link, uber_deep_link
from tests.test_routing import make_fixture_graph


class _FakeResult:
    def __init__(self, rows: list[dict[str, Any]]) -> None:
        self._rows = rows

    def fetchall(self) -> list[dict[str, Any]]:
        return self._rows

    def fetchone(self) -> dict[str, Any] | None:
        return self._rows[0] if self._rows else None


class _FakeBaselineConn:
    def __init__(self, *, with_rates: bool = True) -> None:
        self.with_rates = with_rates

    def execute(self, sql: str, params: tuple[Any, ...] = ()) -> _FakeResult:
        normalized = " ".join(sql.split())
        if "FROM state_rates" in normalized:
            if not self.with_rates:
                return _FakeResult([])
            return _FakeResult(
                [
                    {
                        "region_code": "IN",
                        "mode": "auto",
                        "base": 25,
                        "per_km": 12,
                        "min_fare": 30,
                    },
                    {
                        "region_code": "IN",
                        "mode": "bike_taxi",
                        "base": 15,
                        "per_km": 7,
                        "min_fare": 20,
                    },
                    {
                        "region_code": "IN",
                        "mode": "yellow_taxi",
                        "base": 30,
                        "per_km": 16,
                        "min_fare": 40,
                    },
                    {
                        "region_code": "IN",
                        "mode": "app_cab",
                        "base": 40,
                        "per_km": 15,
                        "min_fare": 60,
                    },
                ]
            )
        return _FakeResult([])


def _build_search_app(*, with_rates: bool = True) -> tuple[Any, _FakeBaselineConn]:
    clear_rate_limits()
    app = create_app(Settings())
    conn = _FakeBaselineConn(with_rates=with_rates)
    app.dependency_overrides[db_session] = lambda: conn
    app.state.transport_graph = make_fixture_graph()
    app.state.use_db_snapping = False
    return app, conn


@pytest.mark.anyio
async def test_three_preferences_return_different_top_results_and_snapshot() -> None:
    app, _ = _build_search_app()
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        cheapest_resp = await client.post(
            "/api/v1/journeys/search",
            json={
                "origin": {"stop_id": "stop-a"},
                "destination": {"stop_id": "stop-d"},
                "preference": "cheapest",
                "group_size": 1,
                "lang": "en",
            },
            headers={"X-Device-Id": "dev-1"},
        )
        fastest_resp = await client.post(
            "/api/v1/journeys/search",
            json={
                "origin": {"stop_id": "stop-a"},
                "destination": {"stop_id": "stop-d"},
                "preference": "fastest",
                "group_size": 1,
                "lang": "en",
            },
            headers={"X-Device-Id": "dev-1"},
        )
        comfortable_resp = await client.post(
            "/api/v1/journeys/search",
            json={
                "origin": {"stop_id": "stop-a"},
                "destination": {"stop_id": "stop-d"},
                "preference": "comfortable",
                "group_size": 1,
                "lang": "en",
            },
            headers={"X-Device-Id": "dev-1"},
        )

        assert cheapest_resp.status_code == 200
        assert fastest_resp.status_code == 200
        assert comfortable_resp.status_code == 200

        c_data = cheapest_resp.json()
        f_data = fastest_resp.json()
        b_data = comfortable_resp.json()

        assert c_data["journeys"][0]["legs"][0]["mode"] == "toto"
        assert f_data["journeys"][0]["legs"][0]["mode"] == "yellow_taxi"
        assert b_data["journeys"][0]["legs"][0]["mode"] == "metro"

        # Verify 'from' and 'to' aliases and booking links on scheduled journey
        first_leg = b_data["journeys"][0]["legs"][0]
        assert "from" in first_leg and "to" in first_leg
        link_kinds = {link["kind"] for link in b_data["journeys"][0]["booking_links"]}
        assert {"uber", "ola", "rapido", "google_maps"}.issubset(link_kinds)

        # Snapshot lookup works without recomputing
        search_id = c_data["search_id"]
        journey_id = c_data["journeys"][0]["id"]
        snap_resp = await client.get(f"/api/v1/journeys/{search_id}/{journey_id}")
        assert snap_resp.status_code == 200
        assert snap_resp.json()["id"] == journey_id

        # Missing snapshot returns 404 standard error
        miss_resp = await client.get(f"/api/v1/journeys/{search_id}/missing-id")
        assert miss_resp.status_code == 404
        assert miss_resp.json()["error"]["code"] == "not_found"


@pytest.mark.anyio
async def test_no_nearby_stops_returns_tier2_baseline_with_notice() -> None:
    app, _ = _build_search_app(with_rates=True)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        resp = await client.post(
            "/api/v1/journeys/search",
            json={
                "origin": {"lat": 28.6139, "lng": 77.2090},  # Delhi
                "destination": {"lat": 27.1767, "lng": 78.0081},  # Agra (~180+ km)
                "preference": "cheapest",
                "group_size": 1,
                "lang": "en",
            },
        )

    assert resp.status_code == 200
    body = resp.json()
    assert body["notice"] == BASELINE_NOTICE
    assert len(body["journeys"]) == 1
    j = body["journeys"][0]
    assert j["tier"] == 2
    assert j["fare"]["confidence"] == "unverified"
    assert [leg["mode"] for leg in j["legs"]] == ["auto", "bike_taxi", "yellow_taxi", "app_cab"]
    link_kinds = {link["kind"] for link in j["booking_links"]}
    assert {"uber", "ola", "rapido", "irctc", "redbus"}.issubset(link_kinds)


@pytest.mark.anyio
async def test_baseline_returns_tier3_when_no_rates_exist() -> None:
    app, _ = _build_search_app(with_rates=False)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        resp = await client.post(
            "/api/v1/journeys/search",
            json={
                "origin": {"lat": 28.6139, "lng": 77.2090},
                "destination": {"lat": 28.5355, "lng": 77.3910},
                "preference": "fastest",
                "group_size": 1,
                "lang": "en",
            },
        )

    assert resp.status_code == 200
    j = resp.json()["journeys"][0]
    assert j["tier"] == 3
    assert j["fare"]["true_cost"] is None


@pytest.mark.anyio
async def test_per_vehicle_fares_divide_by_group_size_and_search_caches() -> None:
    app, _ = _build_search_app()
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        resp_one = await client.post(
            "/api/v1/journeys/search",
            json={
                "origin": {"stop_id": "stop-a"},
                "destination": {"stop_id": "stop-d"},
                "preference": "fastest",
                "group_size": 1,
                "lang": "en",
            },
        )
        resp_three = await client.post(
            "/api/v1/journeys/search",
            json={
                "origin": {"stop_id": "stop-a"},
                "destination": {"stop_id": "stop-d"},
                "preference": "fastest",
                "group_size": 3,
                "lang": "en",
            },
        )
        resp_three_cached = await client.post(
            "/api/v1/journeys/search",
            json={
                "origin": {"stop_id": "stop-a"},
                "destination": {"stop_id": "stop-d"},
                "preference": "fastest",
                "group_size": 3,
                "lang": "en",
            },
        )

    assert resp_one.json()["journeys"][0]["fare"]["true_cost"] == 360.0
    assert resp_three.json()["journeys"][0]["fare"]["true_cost"] == 120.0
    assert resp_three_cached.json()["search_id"] == resp_three.json()["search_id"]


def test_deeplink_urls() -> None:
    uber = uber_deep_link(22.57, 88.37, 22.58, 88.34)
    assert uber.startswith("https://m.uber.com/ul/?action=setPickup")
    assert "pickup[latitude]=22.570000" in uber

    gm = google_maps_transit_link(22.57, 88.37, 22.58, 88.34)
    assert "travelmode=transit" in gm

    links = build_booking_links(22.57, 88.37, 24.0, 88.0, modes=["train"], distance_km=120.0)
    assert {link.kind for link in links} == {
        "uber",
        "ola",
        "rapido",
        "google_maps",
        "irctc",
        "redbus",
    }
