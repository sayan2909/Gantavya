from contextlib import nullcontext
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest

from app.core.config import Settings
from app.db.pool import db_session
from app.main import create_app
from app.services.fares import (
    LegInput,
    ObservationInput,
    aggregate_leg_fare,
    recompute_all,
)

NOW = datetime(2026, 12, 14, 12, 0, tzinfo=UTC)


def _obs(
    obs_id: str,
    amount: float,
    *,
    days_ago: int = 1,
    source: str = "community",
    device_id: str | None = None,
    fare_basis: str = "per_person",
    waited_min: float | None = None,
) -> ObservationInput:
    return ObservationInput(
        id=obs_id,
        leg_id="leg-1",
        amount=amount,
        fare_basis=fare_basis,
        traveled_at=NOW - timedelta(days=days_ago),
        source=source,
        device_id=device_id,
        status="accepted",
        waited_min=waited_min,
    )


def test_official_leg_ignores_bad_report_and_flags_change() -> None:
    leg = LegInput(id="leg-1", fare_basis="per_person", fare_type="fixed", official_fare=15.0)
    obs = [
        _obs("o1", 25.0, days_ago=2, device_id="d1"),
        _obs("o2", 25.0, days_ago=3, device_id="d2"),
        _obs("o3", 24.0, days_ago=4, device_id="d3"),
    ]

    result = aggregate_leg_fare(leg, obs, now=NOW)

    assert result.median == 15.0
    assert result.low == 15.0
    assert result.high == 15.0
    assert result.confidence == "official"
    assert result.create_fare_change_report is True


def test_zero_reports_gives_unverified_from_seed() -> None:
    leg = LegInput(
        id="leg-1",
        fare_basis="per_person",
        fare_type="negotiated",
        seed_fare_low=10.0,
        seed_fare_high=20.0,
    )

    result = aggregate_leg_fare(leg, [], now=NOW)

    assert result.median == 15.0
    assert result.low == 10.0
    assert result.high == 20.0
    assert result.confidence == "unverified"
    assert result.n_reports == 0


def test_two_reports_give_early() -> None:
    leg = LegInput(id="leg-1", fare_basis="per_person", fare_type="negotiated")
    obs = [
        _obs("o1", 20.0, device_id="d1", waited_min=6.0),
        _obs("o2", 22.0, device_id="d2", waited_min=10.0),
    ]

    result = aggregate_leg_fare(leg, obs, now=NOW)

    assert result.confidence == "early"
    assert result.n_distinct_reporters == 2
    assert result.low == 20.0
    assert result.high == 22.0
    assert result.median_wait_min == 8.0


def test_six_spread_reports_give_strong() -> None:
    leg = LegInput(id="leg-1", fare_basis="per_person", fare_type="negotiated")
    obs = [
        _obs("o1", 18.0, device_id="d1"),
        _obs("o2", 20.0, device_id="d2"),
        _obs("o3", 20.0, device_id="d3"),
        _obs("o4", 21.0, device_id="d4"),
        _obs("o5", 22.0, device_id="d5"),
        _obs("o6", 24.0, device_id="d6"),
    ]

    result = aggregate_leg_fare(leg, obs, now=NOW)

    assert result.confidence == "strong"
    assert result.n_distinct_reporters == 6
    assert result.median == 20.0
    assert result.low == 20.0
    assert result.high == 21.75


def test_held_outlier_is_excluded() -> None:
    leg = LegInput(
        id="leg-1",
        fare_basis="per_person",
        fare_type="negotiated",
        current_median=20.0,
    )
    obs = [
        _obs("o1", 20.0, device_id="d1"),
        _obs("o2", 20.0, device_id="d2"),
        _obs("o3", 500.0, device_id="d3"),
    ]

    result = aggregate_leg_fare(leg, obs, now=NOW)

    assert result.held_observation_ids == ["o3"]
    assert result.median == 20.0
    assert result.n_reports == 2


def test_real_hike_sets_possible_change() -> None:
    leg = LegInput(id="leg-1", fare_basis="per_person", fare_type="negotiated")
    obs = [
        _obs("o1", 20.0, days_ago=60, source="admin"),
        _obs("o2", 20.0, days_ago=70, source="admin"),
        _obs("o3", 20.0, days_ago=80, source="admin"),
        _obs("o4", 25.0, days_ago=2, device_id="d1"),
        _obs("o5", 25.0, days_ago=3, device_id="d2"),
        _obs("o6", 26.0, days_ago=4, device_id="d3"),
        _obs("o7", 25.0, days_ago=5, device_id="d4"),
    ]

    result = aggregate_leg_fare(leg, obs, now=NOW)

    assert result.possible_change is True
    assert result.median == 25.0


def test_per_person_and_per_vehicle_observations_never_mix() -> None:
    leg = LegInput(id="leg-1", fare_basis="per_person", fare_type="negotiated")
    obs = [
        _obs("o1", 15.0, fare_basis="per_person", device_id="d1"),
        _obs("o2", 120.0, fare_basis="per_vehicle", device_id="d2"),
    ]

    result = aggregate_leg_fare(leg, obs, now=NOW)

    assert result.n_reports == 1
    assert result.median == 15.0


class _FakeResult:
    def __init__(self, rows: list[dict[str, Any]]) -> None:
        self._rows = rows

    def fetchall(self) -> list[dict[str, Any]]:
        return self._rows

    def fetchone(self) -> dict[str, Any] | None:
        return self._rows[0] if self._rows else None


class _FakeFareConn:
    def __init__(self) -> None:
        self.leg_id = "11111111-1111-1111-1111-111111111111"
        self.observations = [
            {
                "id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
                "leg_id": self.leg_id,
                "amount": 20,
                "fare_basis": "per_person",
                "traveled_at": datetime.now(UTC) - timedelta(days=1),
                "source": "community",
                "device_id": "dev-1",
                "status": "accepted",
                "context": {"waited_min": 5},
                "weight": 0.3,
            },
            {
                "id": "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
                "leg_id": self.leg_id,
                "amount": 22,
                "fare_basis": "per_person",
                "traveled_at": datetime.now(UTC) - timedelta(days=2),
                "source": "community",
                "device_id": "dev-2",
                "status": "accepted",
                "context": {"waited_min": 7},
                "weight": 0.3,
            },
        ]
        self.upserted: dict[str, dict[str, Any]] = {}

    def transaction(self) -> nullcontext[None]:
        return nullcontext()

    def execute(self, sql: str, params: tuple[Any, ...] = ()) -> _FakeResult:
        normalized = " ".join(sql.split())
        if "l.from_stop::text AS from_stop" in normalized:
            return _FakeResult([])
        if "FROM legs l LEFT JOIN leg_fares" in normalized:
            return _FakeResult(
                [
                    {
                        "id": self.leg_id,
                        "fare_basis": "per_person",
                        "fare_type": "negotiated",
                        "official_fare": None,
                        "seed_fare_low": 15,
                        "seed_fare_high": 25,
                        "current_median": None,
                    }
                ]
            )
        if "FROM fare_observations WHERE status = 'accepted'" in normalized:
            return _FakeResult(self.observations)
        if normalized.startswith("INSERT INTO leg_fares"):
            self.upserted[str(params[0])] = {
                "median": params[1],
                "low": params[2],
                "high": params[3],
                "n_reports": params[4],
                "n_distinct_reporters": params[5],
                "confidence": params[6],
                "possible_change": params[7],
                "median_wait_min": params[8],
            }
            return _FakeResult([])
        return _FakeResult([])


@pytest.mark.anyio
async def test_internal_recompute_requires_token_and_updates_leg_fares() -> None:
    app = create_app(Settings(internal_job_token="secret-job-token"))
    conn = _FakeFareConn()
    app.dependency_overrides[db_session] = lambda: conn

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        bad = await client.post("/api/v1/internal/recompute", headers={"X-Internal-Token": "wrong"})
        good = await client.post(
            "/api/v1/internal/recompute",
            headers={"X-Internal-Token": "secret-job-token"},
        )

    assert bad.status_code == 401
    assert bad.json()["error"]["code"] == "unauthorized"
    assert good.status_code == 200
    assert good.json()["recomputed_legs"] == 1
    row = conn.upserted[conn.leg_id]
    assert row["confidence"] == "early"
    assert row["median_wait_min"] == 6.0


def test_postgres_recompute_inserts_observations_and_updates_leg_fares(db_conn) -> None:  # type: ignore[no-untyped-def]
    stop_a = db_conn.execute(
        """
        INSERT INTO stops (name, type, location, search_text)
        VALUES (
            'Test A',
            'station',
            ST_SetSRID(ST_MakePoint(88.36, 22.57), 4326)::geography,
            'test a'
        )
        RETURNING id
        """
    ).fetchone()["id"]
    stop_b = db_conn.execute(
        """
        INSERT INTO stops (name, type, location, search_text)
        VALUES (
            'Test B',
            'toto_stand',
            ST_SetSRID(ST_MakePoint(88.37, 22.58), 4326)::geography,
            'test b'
        )
        RETURNING id
        """
    ).fetchone()["id"]
    leg_id = db_conn.execute(
        """
        INSERT INTO legs (from_stop, to_stop, mode, fare_basis, fare_type, typical_minutes)
        VALUES (%s, %s, 'toto', 'per_person', 'negotiated', 10)
        RETURNING id::text AS id
        """,
        (stop_a, stop_b),
    ).fetchone()["id"]

    now = datetime.now(UTC)
    for idx, amt in enumerate((15, 16, 15), start=1):
        db_conn.execute(
            """
            INSERT INTO fare_observations (
                leg_id, amount, fare_basis, traveled_at, source, device_id
            )
            VALUES (%s::uuid, %s, 'per_person', %s, 'community', %s)
            """,
            (leg_id, amt, now - timedelta(days=idx), f"dev-{idx}"),
        )

    recompute_all(db_conn, leg_ids=[leg_id], now=now)

    lf = db_conn.execute("SELECT * FROM leg_fares WHERE leg_id = %s::uuid", (leg_id,)).fetchone()
    assert lf is not None
    assert float(lf["median"]) == 15.0
    assert lf["confidence"] == "good"
