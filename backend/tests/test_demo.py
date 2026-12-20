import httpx
import pytest

from app.core.config import Settings
from app.core.ratelimit import clear_rate_limits
from app.db.demo import DemoConnection
from app.db.pool import db_session
from app.main import create_app


@pytest.mark.anyio
async def test_demo_seed_data_serves_autocomplete_search_routes_and_admin() -> None:
    clear_rate_limits()
    conn = DemoConnection()
    app = create_app(
        Settings(
            app_env="local",
            admin_token="gantavya-local-admin",
            jwt_secret="gantavya-local-jwt-secret-key-32-chars",
        )
    )
    app.dependency_overrides[db_session] = lambda: conn

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        ac = await client.get("/api/v1/places/autocomplete", params={"q": "sealdah", "lang": "en"})
        assert ac.status_code == 200
        results = ac.json()["results"]
        assert len(results) >= 1
        assert results[0]["name"] == "Sealdah Station"
        sealdah_id = results[0]["id"]

        ac_dest = await client.get(
            "/api/v1/places/autocomplete",
            params={"q": "sector v", "lang": "en"},
        )
        assert ac_dest.status_code == 200
        sector_id = ac_dest.json()["results"][0]["id"]

        search = await client.post(
            "/api/v1/journeys/search",
            json={
                "origin": {"stop_id": sealdah_id},
                "destination": {"stop_id": sector_id},
                "preference": "cheapest",
                "group_size": 1,
                "lang": "en",
            },
        )
        assert search.status_code == 200
        journeys = search.json()["journeys"]
        assert len(journeys) >= 2

        route_page = await client.get("/api/v1/route-pages/howrah-to-esplanade")
        assert route_page.status_code == 200
        assert len(route_page.json()["journeys"]) >= 1

        hubs = await client.get("/api/v1/hubs")
        assert hubs.status_code == 200
        assert len(hubs.json()["hubs"]) >= 3

        cov = await client.get("/api/v1/coverage")
        assert cov.status_code == 200
        assert cov.json()["stops_count"] >= 16

        queue = await client.get(
            "/api/v1/admin/queue",
            headers={"X-Admin-Token": "gantavya-local-admin"},
        )
        assert queue.status_code == 200

        gps_search = await client.post(
            "/api/v1/journeys/search",
            json={
                "origin": {"lat": 22.5701, "lng": 88.3709},
                "destination": {"stop_id": sector_id},
                "preference": "cheapest",
                "group_size": 1,
                "lang": "en",
            },
        )
        assert gps_search.status_code == 200
        assert len(gps_search.json()["journeys"]) >= 1

        rev = await client.get(
            "/api/v1/places/reverse",
            params={"lat": 22.5697, "lng": 88.3704, "lang": "en"},
        )
        assert rev.status_code == 200
        assert rev.json()["name"] == "Sealdah Station"

        # Bongaon -> Habra (even via Nominatim town coordinates) includes local_train
        bh_search = await client.post(
            "/api/v1/journeys/search",
            json={
                "origin": {"lat": 23.0569819, "lng": 88.781352},
                "destination": {"lat": 22.8400629, "lng": 88.6630678},
                "preference": "cheapest",
                "group_size": 1,
                "lang": "en",
            },
        )
        assert bh_search.status_code == 200
        bh_modes = [
            [leg["mode"] for leg in j["legs"]] for j in bh_search.json()["journeys"]
        ]
        assert any("local_train" in modes for modes in bh_modes)

        # Habra -> Sealdah includes local_train
        hs_search = await client.post(
            "/api/v1/journeys/search",
            json={
                "origin": {"lat": 22.8400629, "lng": 88.6630678},
                "destination": {"stop_id": sealdah_id},
                "preference": "cheapest",
                "group_size": 1,
                "lang": "en",
            },
        )
        assert hs_search.status_code == 200
        hs_modes = [
            [leg["mode"] for leg in j["legs"]] for j in hs_search.json()["journeys"]
        ]
        assert any("local_train" in modes for modes in hs_modes)
