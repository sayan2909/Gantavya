from contextlib import nullcontext
from datetime import UTC, datetime
from typing import Any

import httpx
import pytest

from app.core.config import Settings
from app.core.ratelimit import clear_rate_limits
from app.db.pool import db_session
from app.main import create_app


class _FakeResult:
    def __init__(self, rows: list[dict[str, Any]]) -> None:
        self._rows = rows

    def fetchall(self) -> list[dict[str, Any]]:
        return self._rows

    def fetchone(self) -> dict[str, Any] | None:
        return self._rows[0] if self._rows else None


class _FakeContributionConn:
    def __init__(self) -> None:
        self.stop_a = "11111111-1111-1111-1111-111111111111"
        self.stop_b = "22222222-2222-2222-2222-222222222222"
        self.leg_id = "33333333-3333-3333-3333-333333333333"
        self.stops: dict[str, dict[str, Any]] = {
            self.stop_a: {
                "id": self.stop_a,
                "name": "Sealdah",
                "name_bn": "শিয়ালদহ",
                "aliases": ["Sealdaha"],
                "type": "station",
                "lat": 22.5697,
                "lng": 88.3704,
                "landmark_hint": "Main gate",
                "landmark_hint_bn": None,
                "photo_urls": [],
                "region_code": "WB",
                "status": "verified",
            },
            self.stop_b: {
                "id": self.stop_b,
                "name": "Esplanade",
                "name_bn": "এসপ্ল্যানেড",
                "aliases": [],
                "type": "metro_station",
                "lat": 22.5649,
                "lng": 88.3518,
                "landmark_hint": "Gate 2",
                "landmark_hint_bn": None,
                "photo_urls": [],
                "region_code": "WB",
                "status": "verified",
            },
        }
        self.legs: dict[str, dict[str, Any]] = {
            self.leg_id: {
                "id": self.leg_id,
                "from_stop": self.stop_a,
                "to_stop": self.stop_b,
                "mode": "toto",
                "operator": None,
                "vehicle_type": "toto",
                "fare_basis": "per_person",
                "fare_type": "negotiated",
                "official_fare": None,
                "seed_fare_low": 10.0,
                "seed_fare_high": 20.0,
                "typical_minutes": 15,
                "distance_km": 2.0,
                "reliability": 0.8,
                "directions": [],
                "notes": None,
                "status": "verified",
                "last_verified_at": None,
                "current_median": 15.0,
            }
        }
        self.fare_observations: list[dict[str, Any]] = []
        self.leg_fares: dict[str, dict[str, Any]] = {}
        self.reports: list[dict[str, Any]] = []
        self.trip_feedback: list[dict[str, Any]] = []
        self.shared_journeys: dict[str, dict[str, Any]] = {}
        self.audit_log: list[dict[str, Any]] = []

    def transaction(self) -> nullcontext[None]:
        return nullcontext()

    def execute(self, sql: str, params: tuple[Any, ...] = ()) -> _FakeResult:
        normalized = " ".join(sql.split())

        if "FROM legs l LEFT JOIN leg_fares lf ON lf.leg_id = l.id WHERE l.id = %s" in normalized:
            lid = str(params[0])
            leg = self.legs.get(lid)
            return _FakeResult([leg] if leg else [])

        if "FROM legs l LEFT JOIN leg_fares lf ON lf.leg_id = l.id WHERE l.id = ANY" in normalized:
            lids = {str(x) for x in params[0]}
            return _FakeResult([leg for lid, leg in self.legs.items() if lid in lids])

        if "FROM fare_observations WHERE leg_id = %s AND device_id = %s" in normalized:
            lid, dev = str(params[0]), str(params[1])
            matches = [
                o for o in self.fare_observations if o["leg_id"] == lid and o["device_id"] == dev
            ]
            return _FakeResult(matches[:1])

        if normalized.startswith("INSERT INTO fare_observations"):
            obs_id = f"aaaa0000-0000-0000-0000-{len(self.fare_observations) + 1:012d}"
            self.fare_observations.append(
                {
                    "id": obs_id,
                    "leg_id": str(params[0]),
                    "amount": float(params[1]),
                    "fare_basis": str(params[2]),
                    "vehicle_type": params[3],
                    "time_band": params[4],
                    "traveled_at": params[5],
                    "source": "community",
                    "device_id": params[6],
                    "weight": float(params[7]),
                    "status": str(params[8]),
                    "context": {},
                    "created_at": datetime.now(UTC),
                }
            )
            return _FakeResult([])

        if normalized.startswith("INSERT INTO trip_feedback"):
            fid = f"bbbb0000-0000-0000-0000-{len(self.trip_feedback) + 1:012d}"
            self.trip_feedback.append({"id": fid, "device_id": params[7]})
            return _FakeResult([{"id": fid}])

        if normalized.startswith("INSERT INTO reports"):
            rid = f"cccc0000-0000-0000-0000-{len(self.reports) + 1:012d}"
            self.reports.append(
                {
                    "id": rid,
                    "kind": params[0],
                    "target_type": params[1],
                    "target_id": str(params[2]) if params[2] else None,
                    "note": params[3],
                    "device_id": params[4],
                    "status": "open",
                    "created_at": datetime.now(UTC),
                }
            )
            return _FakeResult([{"id": rid}])

        if "SELECT 1 FROM shared_journeys WHERE code = %s" in normalized:
            return _FakeResult([{"1": 1}] if str(params[0]) in self.shared_journeys else [])

        if normalized.startswith("INSERT INTO shared_journeys"):
            self.shared_journeys[str(params[0])] = {
                "code": str(params[0]),
                "journey_snapshot": {"sample": True},
                "created_at": datetime.now(UTC),
            }
            return _FakeResult([])

        if "FROM shared_journeys WHERE code = %s" in normalized:
            row = self.shared_journeys.get(str(params[0]))
            return _FakeResult([row] if row else [])

        if "FROM route_pages rp" in normalized:
            rp_row = {
                "slug": "sealdah-to-esplanade",
                "from_stop": self.stop_a,
                "to_stop": self.stop_b,
                "from_name": "Sealdah",
                "from_name_bn": "শিয়ালদহ",
                "to_name": "Esplanade",
                "to_name_bn": "এসপ্ল্যানেড",
                "title": "Sealdah to Esplanade",
                "title_bn": None,
                "intro": "Direct toto corridor",
                "intro_bn": None,
            }
            if "WHERE rp.slug = %s" in normalized:
                return _FakeResult([rp_row] if str(params[0]) == rp_row["slug"] else [])
            return _FakeResult([rp_row])

        if "FROM fare_observations fo JOIN legs l" in normalized:
            held = [
                {**o, "from_name": "Sealdah", "to_name": "Esplanade", "mode": "toto"}
                for o in self.fare_observations
                if o["status"] == "held"
            ]
            return _FakeResult(held)

        if "FROM reports WHERE status = 'open'" in normalized:
            return _FakeResult([r for r in self.reports if r["status"] == "open"])

        if (
            "SELECT id::text AS id, leg_id::text AS leg_id, amount, status FROM fare_observations"
            in normalized
        ):
            fid = str(params[0])
            row = next((o for o in self.fare_observations if o["id"] == fid), None)
            return _FakeResult([row] if row else [])

        if normalized.startswith("UPDATE fare_observations SET status = %s"):
            new_status, fid = str(params[0]), str(params[1])
            for o in self.fare_observations:
                if o["id"] == fid:
                    o["status"] = new_status
            return _FakeResult([])

        if "FROM fare_observations WHERE leg_id = ANY" in normalized:
            lids = {str(x) for x in params[0]}
            return _FakeResult(
                [
                    o
                    for o in self.fare_observations
                    if o["leg_id"] in lids and o["status"] == "accepted"
                ]
            )

        if normalized.startswith("INSERT INTO leg_fares"):
            self.leg_fares[str(params[0])] = {
                "median": params[1],
                "confidence": params[6],
                "n_reports": params[4],
            }
            return _FakeResult([])

        if "SELECT id::text AS id, kind, status FROM reports" in normalized:
            rid = str(params[0])
            row = next((r for r in self.reports if r["id"] == rid), None)
            return _FakeResult([row] if row else [])

        if normalized.startswith("UPDATE reports SET status = %s"):
            new_status, rid = str(params[0]), str(params[1])
            for r in self.reports:
                if r["id"] == rid:
                    r["status"] = new_status
            return _FakeResult([])

        if "FROM stops WHERE id = %s" in normalized:
            row = self.stops.get(str(params[0]))
            return _FakeResult([row] if row else [])

        if normalized.startswith("UPDATE stops SET"):
            sid = str(params[-1])
            if sid in self.stops:
                self.stops[sid]["landmark_hint"] = str(params[0])
            return _FakeResult([])

        if normalized.startswith("INSERT INTO audit_log"):
            self.audit_log.append(
                {"actor": params[0], "action": params[1], "target_type": params[2]}
            )
            return _FakeResult([])

        if "FROM stops WHERE status = 'verified'" in normalized:
            return _FakeResult(list(self.stops.values()))

        if "l.from_stop::text AS from_stop" in normalized:
            return _FakeResult(list(self.legs.values()))

        if "FROM transfers" in normalized:
            return _FakeResult([])

        return _FakeResult([])


@pytest.fixture()
def contrib_app():  # type: ignore[no-untyped-def]
    clear_rate_limits()
    app = create_app(Settings(admin_token="admin-secret"))
    conn = _FakeContributionConn()
    app.dependency_overrides[db_session] = lambda: conn
    app.state.use_db_snapping = False
    yield app, conn
    app.dependency_overrides.clear()


@pytest.mark.anyio
async def test_duplicate_and_honeypot_rejected_quietly_and_outlier_held(contrib_app) -> None:  # type: ignore[no-untyped-def]
    app, conn = contrib_app
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        # Honeypot silently ignored
        hp_resp = await client.post(
            "/api/v1/fares",
            headers={"X-Device-Id": "dev-hp"},
            json={
                "leg_id": conn.leg_id,
                "amount": 16,
                "fare_basis": "per_person",
                "hp": "spam-bot",
            },
        )
        assert hp_resp.status_code == 200
        assert hp_resp.json() == {"ok": True, "id": None}
        assert len(conn.fare_observations) == 0

        # Valid normal report accepted
        ok_resp = await client.post(
            "/api/v1/fares",
            headers={"X-Device-Id": "dev-1"},
            json={"leg_id": conn.leg_id, "amount": 16, "fare_basis": "per_person"},
        )
        assert ok_resp.status_code == 200
        assert len(conn.fare_observations) == 1
        assert conn.fare_observations[0]["status"] == "accepted"

        # Duplicate report same device/leg/day rejected quietly
        dup_resp = await client.post(
            "/api/v1/fares",
            headers={"X-Device-Id": "dev-1"},
            json={"leg_id": conn.leg_id, "amount": 18, "fare_basis": "per_person"},
        )
        assert dup_resp.status_code == 200
        assert dup_resp.json()["ok"] is True
        assert len(conn.fare_observations) == 1

        # Outlier (> 3x 15.0) goes to held, still returning ok: true
        out_resp = await client.post(
            "/api/v1/fares",
            headers={"X-Device-Id": "dev-2"},
            json={"leg_id": conn.leg_id, "amount": 200, "fare_basis": "per_person"},
        )
        assert out_resp.status_code == 200
        assert out_resp.json()["ok"] is True
        assert len(conn.fare_observations) == 2
        assert conn.fare_observations[1]["status"] == "held"


@pytest.mark.anyio
async def test_admin_auth_moderation_recompute_and_audit_log(contrib_app) -> None:  # type: ignore[no-untyped-def]
    app, conn = contrib_app
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        # Wrong admin token returns 401
        unauth = await client.get(
            "/api/v1/admin/queue",
            headers={"X-Admin-Token": "wrong-token"},
        )
        assert unauth.status_code == 401
        assert unauth.json()["error"]["code"] == "unauthorized"

        # Submit an outlier fare and an open report
        await client.post(
            "/api/v1/fares",
            headers={"X-Device-Id": "dev-outlier"},
            json={"leg_id": conn.leg_id, "amount": 200, "fare_basis": "per_person"},
        )
        rep = await client.post(
            "/api/v1/reports",
            headers={"X-Device-Id": "dev-rep"},
            json={"kind": "missing_stop", "note": "Add Shyambazar five-point"},
        )
        assert rep.status_code == 200

        queue = await client.get(
            "/api/v1/admin/queue",
            headers={"X-Admin-Token": "admin-secret"},
        )
        assert queue.status_code == 200
        q_data = queue.json()
        assert len(q_data["held_fares"]) == 1
        assert len(q_data["open_reports"]) == 1

        # Accept held fare -> sets accepted, recomputes leg_fares, writes audit_log
        fare_id = q_data["held_fares"][0]["id"]
        accept = await client.post(
            f"/api/v1/admin/fares/{fare_id}/accept",
            headers={"X-Admin-Token": "admin-secret"},
        )
        assert accept.status_code == 200
        assert conn.fare_observations[0]["status"] == "accepted"
        assert conn.leg_id in conn.leg_fares

        # Resolve report & patch stop -> audit_log rows recorded
        report_id = q_data["open_reports"][0]["id"]
        resolved = await client.post(
            f"/api/v1/admin/reports/{report_id}/resolve",
            headers={"X-Admin-Token": "admin-secret"},
        )
        assert resolved.status_code == 200
        patched = await client.patch(
            f"/api/v1/admin/stops/{conn.stop_a}",
            headers={"X-Admin-Token": "admin-secret"},
            json={"landmark_hint": "Opposite flyover pillar 4"},
        )
        assert patched.status_code == 200
        assert [entry["action"] for entry in conn.audit_log] == [
            "fare_accepted",
            "report_resolve",
            "stop_patch",
        ]

        tpl = await client.get(
            "/api/v1/admin/import/template/stops",
            headers={"X-Admin-Token": "admin-secret"},
        )
        assert tpl.status_code == 200
        assert tpl.text.startswith("name,name_bn,aliases,type,lat,lng")


@pytest.mark.anyio
async def test_share_codes_and_route_pages(contrib_app) -> None:  # type: ignore[no-untyped-def]
    app, _ = contrib_app
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        share_resp = await client.post(
            "/api/v1/journeys/share",
            json={"journey_snapshot": {"id": "j-1", "total_minutes": 15}},
        )
        assert share_resp.status_code == 200
        code = share_resp.json()["code"]
        assert len(code) == 8

        get_share = await client.get(f"/api/v1/s/{code}")
        assert get_share.status_code == 200
        assert get_share.json()["code"] == code

        rp_list = await client.get("/api/v1/route-pages")
        assert rp_list.status_code == 200
        assert rp_list.json()["route_pages"][0]["slug"] == "sealdah-to-esplanade"

        rp_detail = await client.get("/api/v1/route-pages/sealdah-to-esplanade")
        assert rp_detail.status_code == 200
        assert len(rp_detail.json()["journeys"]) == 1
