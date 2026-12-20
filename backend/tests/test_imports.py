from contextlib import nullcontext
from pathlib import Path

import pytest

from app.db.migrate import apply_migrations
from app.db.pool import create_pool
from app.services.imports import (
    FareCsvRow,
    LegCsvRow,
    RoutePageCsvRow,
    StopCsvRow,
    build_search_text,
    format_report,
    import_csv_file,
    import_csv_text,
    pair_directions,
)


def test_create_pool_sets_prepare_threshold_none() -> None:
    pool = create_pool("postgresql://user:pass@localhost:5432/gantavya", open_pool=False)
    try:
        assert pool.kwargs.get("prepare_threshold") is None
    finally:
        pool.close()


def test_build_search_text_and_pair_directions() -> None:
    text = build_search_text("Sealdah Station", "শিয়ালদহ স্টেশন", ["Sealdah", "Sealdaha"])
    assert text == "sealdah station শিয়ালদহ স্টেশন sealdah sealdaha"

    paired = pair_directions(["Exit gate", "Cross road"], ["গেট দিয়ে বের হন"])
    assert paired == [
        {"en": "Exit gate", "bn": "গেট দিয়ে বের হন"},
        {"en": "Cross road", "bn": ""},
    ]


def test_csv_row_validation_accepts_valid_and_rejects_bad() -> None:
    stop = StopCsvRow.model_validate(
        {
            "name": "Sealdah Station",
            "name_bn": "শিয়ালদহ",
            "aliases": "Sealdah|Sealdaha",
            "type": "station",
            "lat": "22.5697",
            "lng": "88.3704",
            "zone": "",
            "region_code": "",
        }
    )
    assert stop.aliases == ["Sealdah", "Sealdaha"]
    assert stop.zone == "kolkata"
    assert stop.region_code == "WB"

    with pytest.raises(ValueError):
        StopCsvRow.model_validate(
            {
                "name": "Bad Stop",
                "type": "spaceship_pad",
                "lat": "22.5",
                "lng": "88.3",
            }
        )

    leg = LegCsvRow.model_validate(
        {
            "from_name": "Sealdah Station",
            "to_name": "Example Toto Stand",
            "mode": "toto",
            "typical_minutes": "10",
            "reverse": "true",
        }
    )
    assert leg.reverse is True
    assert leg.fare_basis == "per_person"

    fare = FareCsvRow.model_validate(
        {
            "from_name": "Sealdah Station",
            "to_name": "Example Toto Stand",
            "mode": "toto",
            "amount": "15",
            "fare_basis": "per_person",
            "traveled_at": "2026-12-14",
        }
    )
    assert fare.amount == 15.0

    route_page = RoutePageCsvRow.model_validate(
        {
            "slug": "sealdah-to-example",
            "from_name": "Sealdah Station",
            "to_name": "Example Toto Stand",
            "title": "Sealdah to Example",
        }
    )
    assert route_page.slug == "sealdah-to-example"


class _FakeResult:
    def __init__(self, rows: list[dict[str, object]]) -> None:
        self._rows = rows

    def fetchall(self) -> list[dict[str, object]]:
        return self._rows

    def fetchone(self) -> dict[str, object] | None:
        return self._rows[0] if self._rows else None


class _FakeMigrationConn:
    def __init__(self) -> None:
        self.applied: list[str] = []
        self.executed_sql: list[str] = []

    def transaction(self) -> nullcontext[None]:
        return nullcontext()

    def execute(self, sql: str, params: tuple[object, ...] = ()) -> _FakeResult:
        normalized = " ".join(sql.split())
        if normalized.startswith("SELECT version FROM schema_migrations"):
            return _FakeResult([{"version": v} for v in self.applied])
        if normalized.startswith("INSERT INTO schema_migrations"):
            self.applied.append(str(params[0]))
            return _FakeResult([])
        self.executed_sql.append(sql)
        return _FakeResult([])


def test_apply_migrations_runs_in_order_and_only_once(tmp_path: Path) -> None:
    (tmp_path / "002_second.sql").write_text("SELECT 2;", encoding="utf-8")
    (tmp_path / "001_first.sql").write_text("SELECT 1;", encoding="utf-8")

    conn = _FakeMigrationConn()
    first_run = apply_migrations(conn, tmp_path)  # type: ignore[arg-type]
    second_run = apply_migrations(conn, tmp_path)  # type: ignore[arg-type]

    assert first_run == ["001_first.sql", "002_second.sql"]
    assert second_run == []
    migration_queries = [s for s in conn.executed_sql if not s.strip().startswith("CREATE TABLE")]
    assert migration_queries == ["SELECT 1;", "SELECT 2;"]


class _FakeImportConn:
    def __init__(self) -> None:
        self.stops: dict[tuple[str, str], str] = {}

    def transaction(self) -> nullcontext[None]:
        return nullcontext()

    def execute(self, sql: str, params: tuple[object, ...] = ()) -> _FakeResult:
        normalized = " ".join(sql.split())
        if "SELECT id FROM stops WHERE LOWER(name) = LOWER(%s) AND zone = %s" in normalized:
            key = (str(params[0]).lower(), str(params[1]))
            stop_id = self.stops.get(key)
            return _FakeResult([{"id": stop_id}] if stop_id else [])
        if normalized.startswith("INSERT INTO stops"):
            key = (str(params[0]).lower(), str(params[12]))
            self.stops[key] = f"stop-{len(self.stops) + 1}"
            return _FakeResult([])
        if normalized.startswith("UPDATE stops"):
            return _FakeResult([])
        return _FakeResult([])


def test_import_csv_reports_bad_rows_without_aborting() -> None:
    csv_text = (
        "name,name_bn,aliases,type,lat,lng,landmark_hint,landmark_hint_bn,"
        "photo_urls,parent_name,zone,region_code,last_verified_at\n"
        "Sealdah Station,,Sealdah,station,22.5697,88.3704,,,,,kolkata,WB,\n"
        "Bad Row,,Bad,unknown_type,22.5,88.3,,,,,kolkata,WB,\n"
        "Howrah Station,,Howrah,station,22.5839,88.3426,,,,,kolkata,WB,\n"
    )
    conn = _FakeImportConn()

    report = import_csv_text(conn, "stops", csv_text)  # type: ignore[arg-type]

    assert report.total_rows == 3
    assert report.imported == 2
    assert len(report.errors) == 1
    assert report.errors[0].row_number == 3
    rendered = format_report(report)
    assert "Row 3:" in rendered


def test_postgres_seed_import_is_idempotent(db_conn, seed_dir: Path) -> None:  # type: ignore[no-untyped-def]
    for kind in ("stops", "legs", "fares", "route_pages"):
        first = import_csv_file(db_conn, kind, seed_dir / f"{kind}.csv")  # type: ignore[arg-type]
        assert first.errors == []

    stop_count_1 = db_conn.execute("SELECT COUNT(*) AS c FROM stops").fetchone()["c"]
    leg_count_1 = db_conn.execute("SELECT COUNT(*) AS c FROM legs").fetchone()["c"]
    fare_count_1 = db_conn.execute("SELECT COUNT(*) AS c FROM fare_observations").fetchone()["c"]
    page_count_1 = db_conn.execute("SELECT COUNT(*) AS c FROM route_pages").fetchone()["c"]

    for kind in ("stops", "legs", "fares", "route_pages"):
        second = import_csv_file(db_conn, kind, seed_dir / f"{kind}.csv")  # type: ignore[arg-type]
        assert second.errors == []

    assert db_conn.execute("SELECT COUNT(*) AS c FROM stops").fetchone()["c"] == stop_count_1
    assert db_conn.execute("SELECT COUNT(*) AS c FROM legs").fetchone()["c"] == leg_count_1
    assert (
        db_conn.execute("SELECT COUNT(*) AS c FROM fare_observations").fetchone()["c"]
        == fare_count_1
    )
    assert db_conn.execute("SELECT COUNT(*) AS c FROM route_pages").fetchone()["c"] == page_count_1
