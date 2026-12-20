import argparse
import csv
import io
import json
import sys
from dataclasses import dataclass, field
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any, Literal

import psycopg
from psycopg import Connection
from psycopg.rows import dict_row
from pydantic import BaseModel, Field, ValidationError, field_validator

from app.core.config import get_settings

ImportKind = Literal["stops", "legs", "fares", "route_pages"]

VALID_STOP_TYPES = frozenset(
    {
        "station",
        "metro_station",
        "bus_stand",
        "bus_terminus",
        "toto_stand",
        "auto_stand",
        "taxi_stand",
        "ferry_ghat",
        "airport",
        "landmark",
        "market",
        "crossing",
    }
)
VALID_MODES = frozenset(
    {
        "walk",
        "toto",
        "e_rickshaw",
        "shared_auto",
        "auto",
        "yellow_taxi",
        "prepaid_taxi",
        "app_cab",
        "bike_taxi",
        "city_bus",
        "metro",
        "local_train",
        "train",
        "tram",
        "ferry",
        "flight",
    }
)
VALID_FARE_BASES = frozenset({"per_person", "per_vehicle"})
VALID_FARE_TYPES = frozenset({"fixed", "metered", "tariff_card", "negotiated", "app_estimate"})
VALID_SCHEDULE_TYPES = frozenset({"frequency", "fills_up", "on_demand", "timetable"})
VALID_TIME_BANDS = frozenset({"morning", "day", "evening", "night"})


def _opt_str(value: Any) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def _split_pipes(value: Any) -> list[str]:
    text = _opt_str(value)
    if not text:
        return []
    return [part.strip() for part in text.split("|") if part.strip()]


def _parse_bool(value: Any) -> bool:
    text = (_opt_str(value) or "").lower()
    if text in {"", "false", "0", "no", "n"}:
        return False
    if text in {"true", "1", "yes", "y"}:
        return True
    raise ValueError(f"Invalid boolean value: {value!r}")


def _opt_float(value: Any) -> float | None:
    text = _opt_str(value)
    if text is None:
        return None
    return float(text)


def _opt_int(value: Any) -> int | None:
    text = _opt_str(value)
    if text is None:
        return None
    return int(text)


def _opt_datetime(value: Any) -> datetime | None:
    text = _opt_str(value)
    if text is None:
        return None
    if len(text) == 10 and text[4] == "-" and text[7] == "-":
        parsed_date = date.fromisoformat(text)
        return datetime(parsed_date.year, parsed_date.month, parsed_date.day, tzinfo=UTC)
    dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=UTC)


def build_search_text(name: str, name_bn: str | None, aliases: list[str]) -> str:
    """Build lowercased search_text from English name, Bengali name, and aliases."""
    parts = [name, *( [name_bn] if name_bn else [] ), *aliases]
    cleaned = [p.strip().lower() for p in parts if p and p.strip()]
    return " ".join(dict.fromkeys(cleaned))


def pair_directions(directions_en: list[str], directions_bn: list[str]) -> list[dict[str, str]]:
    """Pair pipe-separated English and Bengali step instructions into JSONB objects."""
    total = max(len(directions_en), len(directions_bn))
    return [
        {
            "en": directions_en[i] if i < len(directions_en) else "",
            "bn": directions_bn[i] if i < len(directions_bn) else "",
        }
        for i in range(total)
    ]


class StopCsvRow(BaseModel):
    name: str
    name_bn: str | None = None
    aliases: list[str] = Field(default_factory=list)
    type: str
    lat: float
    lng: float
    landmark_hint: str | None = None
    landmark_hint_bn: str | None = None
    photo_urls: list[str] = Field(default_factory=list)
    parent_name: str | None = None
    zone: str = "kolkata"
    region_code: str = "WB"
    last_verified_at: datetime | None = None

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: Any) -> str:
        text = _opt_str(v)
        if not text:
            raise ValueError("name is required")
        return text

    @field_validator("name_bn", "landmark_hint", "landmark_hint_bn", "parent_name", mode="before")
    @classmethod
    def clean_opt_str(cls, v: Any) -> str | None:
        return _opt_str(v)

    @field_validator("aliases", "photo_urls", mode="before")
    @classmethod
    def clean_pipe_list(cls, v: Any) -> list[str]:
        return v if isinstance(v, list) else _split_pipes(v)

    @field_validator("type")
    @classmethod
    def validate_type(cls, v: Any) -> str:
        text = (_opt_str(v) or "").lower()
        if text not in VALID_STOP_TYPES:
            raise ValueError(f"Invalid stop type: {v!r}")
        return text

    @field_validator("lat")
    @classmethod
    def validate_lat(cls, v: Any) -> float:
        val = float(v)
        if not (-90.0 <= val <= 90.0):
            raise ValueError(f"lat out of range: {val}")
        return val

    @field_validator("lng")
    @classmethod
    def validate_lng(cls, v: Any) -> float:
        val = float(v)
        if not (-180.0 <= val <= 180.0):
            raise ValueError(f"lng out of range: {val}")
        return val

    @field_validator("zone", mode="before")
    @classmethod
    def clean_zone(cls, v: Any) -> str:
        return (_opt_str(v) or "kolkata").lower()

    @field_validator("region_code", mode="before")
    @classmethod
    def clean_region(cls, v: Any) -> str:
        return (_opt_str(v) or "WB").upper()

    @field_validator("last_verified_at", mode="before")
    @classmethod
    def clean_dt(cls, v: Any) -> datetime | None:
        return v if isinstance(v, datetime) else _opt_datetime(v)


class LegCsvRow(BaseModel):
    from_name: str
    to_name: str
    mode: str
    operator: str | None = None
    vehicle_type: str | None = None
    fare_basis: str = "per_person"
    fare_type: str = "negotiated"
    official_fare: float | None = None
    seed_fare_low: float | None = None
    seed_fare_high: float | None = None
    typical_minutes: int
    distance_km: float | None = None
    reliability: float = 0.8
    directions_en: list[str] = Field(default_factory=list)
    directions_bn: list[str] = Field(default_factory=list)
    schedule_type: str | None = None
    interval_min: int | None = None
    first: str | None = None
    last: str | None = None
    reverse: bool = False
    notes: str | None = None
    last_verified_at: datetime | None = None

    @field_validator("from_name", "to_name")
    @classmethod
    def validate_stop_names(cls, v: Any) -> str:
        text = _opt_str(v)
        if not text:
            raise ValueError("from_name and to_name are required")
        return text

    @field_validator("mode")
    @classmethod
    def validate_mode(cls, v: Any) -> str:
        text = (_opt_str(v) or "").lower()
        if text not in VALID_MODES:
            raise ValueError(f"Invalid mode: {v!r}")
        return text

    @field_validator("operator", "vehicle_type", "first", "last", "notes", mode="before")
    @classmethod
    def clean_opt_str(cls, v: Any) -> str | None:
        return _opt_str(v)

    @field_validator("fare_basis", mode="before")
    @classmethod
    def validate_fare_basis(cls, v: Any) -> str:
        text = (_opt_str(v) or "per_person").lower()
        if text not in VALID_FARE_BASES:
            raise ValueError(f"Invalid fare_basis: {v!r}")
        return text

    @field_validator("fare_type", mode="before")
    @classmethod
    def validate_fare_type(cls, v: Any) -> str:
        text = (_opt_str(v) or "negotiated").lower()
        if text not in VALID_FARE_TYPES:
            raise ValueError(f"Invalid fare_type: {v!r}")
        return text

    @field_validator(
        "official_fare",
        "seed_fare_low",
        "seed_fare_high",
        "distance_km",
        mode="before",
    )
    @classmethod
    def clean_opt_float(cls, v: Any) -> float | None:
        val = _opt_float(v)
        if val is not None and val < 0:
            raise ValueError("Numeric fare/distance cannot be negative")
        return val

    @field_validator("typical_minutes", mode="before")
    @classmethod
    def validate_minutes(cls, v: Any) -> int:
        val = _opt_int(v)
        if val is None or val <= 0:
            raise ValueError("typical_minutes must be a positive integer")
        return val

    @field_validator("interval_min", mode="before")
    @classmethod
    def clean_interval(cls, v: Any) -> int | None:
        val = _opt_int(v)
        if val is not None and val <= 0:
            raise ValueError("interval_min must be positive")
        return val

    @field_validator("reliability", mode="before")
    @classmethod
    def validate_reliability(cls, v: Any) -> float:
        val = _opt_float(v)
        if val is None:
            return 0.8
        if not (0.0 <= val <= 1.0):
            raise ValueError("reliability must be between 0 and 1")
        return val

    @field_validator("directions_en", "directions_bn", mode="before")
    @classmethod
    def clean_directions(cls, v: Any) -> list[str]:
        return v if isinstance(v, list) else _split_pipes(v)

    @field_validator("schedule_type", mode="before")
    @classmethod
    def validate_schedule_type(cls, v: Any) -> str | None:
        text = _opt_str(v)
        if text is None:
            return None
        lower = text.lower()
        if lower not in VALID_SCHEDULE_TYPES:
            raise ValueError(f"Invalid schedule_type: {v!r}")
        return lower

    @field_validator("reverse", mode="before")
    @classmethod
    def clean_reverse(cls, v: Any) -> bool:
        return v if isinstance(v, bool) else _parse_bool(v)

    @field_validator("last_verified_at", mode="before")
    @classmethod
    def clean_dt(cls, v: Any) -> datetime | None:
        return v if isinstance(v, datetime) else _opt_datetime(v)


class FareCsvRow(BaseModel):
    from_name: str
    to_name: str
    mode: str
    amount: float
    fare_basis: str
    time_band: str | None = None
    traveled_at: datetime
    vehicle_type: str | None = None
    waited_min: int | None = None

    @field_validator("from_name", "to_name")
    @classmethod
    def validate_stop_names(cls, v: Any) -> str:
        text = _opt_str(v)
        if not text:
            raise ValueError("from_name and to_name are required")
        return text

    @field_validator("mode")
    @classmethod
    def validate_mode(cls, v: Any) -> str:
        text = (_opt_str(v) or "").lower()
        if text not in VALID_MODES:
            raise ValueError(f"Invalid mode: {v!r}")
        return text

    @field_validator("amount", mode="before")
    @classmethod
    def validate_amount(cls, v: Any) -> float:
        val = _opt_float(v)
        if val is None or val <= 0 or val > 20000:
            raise ValueError("amount must be > 0 and <= 20000")
        return val

    @field_validator("fare_basis", mode="before")
    @classmethod
    def validate_fare_basis(cls, v: Any) -> str:
        text = (_opt_str(v) or "").lower()
        if text not in VALID_FARE_BASES:
            raise ValueError(f"Invalid fare_basis: {v!r}")
        return text

    @field_validator("time_band", mode="before")
    @classmethod
    def validate_time_band(cls, v: Any) -> str | None:
        text = _opt_str(v)
        if text is None:
            return None
        lower = text.lower()
        if lower not in VALID_TIME_BANDS:
            raise ValueError(f"Invalid time_band: {v!r}")
        return lower

    @field_validator("traveled_at", mode="before")
    @classmethod
    def validate_traveled_at(cls, v: Any) -> datetime:
        if isinstance(v, datetime):
            return v
        parsed = _opt_datetime(v)
        if parsed is None:
            raise ValueError("traveled_at is required")
        return parsed

    @field_validator("vehicle_type", mode="before")
    @classmethod
    def clean_vehicle_type(cls, v: Any) -> str | None:
        return _opt_str(v)

    @field_validator("waited_min", mode="before")
    @classmethod
    def validate_waited_min(cls, v: Any) -> int | None:
        val = _opt_int(v)
        if val is not None and val < 0:
            raise ValueError("waited_min cannot be negative")
        return val


class RoutePageCsvRow(BaseModel):
    slug: str
    from_name: str
    to_name: str
    title: str
    title_bn: str | None = None
    intro: str | None = None
    intro_bn: str | None = None

    @field_validator("slug", "from_name", "to_name", "title")
    @classmethod
    def validate_required(cls, v: Any) -> str:
        text = _opt_str(v)
        if not text:
            raise ValueError("slug, from_name, to_name, and title are required")
        return text

    @field_validator("title_bn", "intro", "intro_bn", mode="before")
    @classmethod
    def clean_opt_str(cls, v: Any) -> str | None:
        return _opt_str(v)


@dataclass
class ImportRowError:
    row_number: int
    message: str


@dataclass
class ImportReport:
    kind: ImportKind
    total_rows: int = 0
    imported: int = 0
    skipped_duplicates: int = 0
    errors: list[ImportRowError] = field(default_factory=list)


def _resolve_stop_id(conn: Connection, name: str) -> Any:
    row = conn.execute(
        "SELECT id FROM stops WHERE LOWER(name) = LOWER(%s) LIMIT 1",
        (name,),
    ).fetchone()
    if row is None:
        raise ValueError(f"Stop not found: {name!r}")
    return row["id"]


def _upsert_stop(conn: Connection, row: StopCsvRow) -> None:
    parent_id = _resolve_stop_id(conn, row.parent_name) if row.parent_name else None
    search_text = build_search_text(row.name, row.name_bn, row.aliases)
    existing = conn.execute(
        "SELECT id FROM stops WHERE LOWER(name) = LOWER(%s) AND zone = %s LIMIT 1",
        (row.name, row.zone),
    ).fetchone()

    if existing is not None:
        conn.execute(
            """
            UPDATE stops
            SET name = %s,
                name_bn = %s,
                aliases = %s,
                search_text = %s,
                type = %s,
                location = ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography,
                landmark_hint = %s,
                landmark_hint_bn = %s,
                photo_urls = %s,
                parent_stop_id = %s,
                region_code = %s,
                source = 'admin',
                status = 'verified',
                last_verified_at = %s
            WHERE id = %s
            """,
            (
                row.name,
                row.name_bn,
                row.aliases,
                search_text,
                row.type,
                row.lng,
                row.lat,
                row.landmark_hint,
                row.landmark_hint_bn,
                row.photo_urls,
                parent_id,
                row.region_code,
                row.last_verified_at,
                existing["id"],
            ),
        )
    else:
        conn.execute(
            """
            INSERT INTO stops (
                name, name_bn, aliases, search_text, type, location,
                landmark_hint, landmark_hint_bn, photo_urls, parent_stop_id,
                region_code, zone, source, status, last_verified_at
            ) VALUES (
                %s, %s, %s, %s, %s, ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography,
                %s, %s, %s, %s, %s, %s, 'admin', 'verified', %s
            )
            """,
            (
                row.name,
                row.name_bn,
                row.aliases,
                search_text,
                row.type,
                row.lng,
                row.lat,
                row.landmark_hint,
                row.landmark_hint_bn,
                row.photo_urls,
                parent_id,
                row.region_code,
                row.zone,
                row.last_verified_at,
            ),
        )


def _upsert_single_leg(
    conn: Connection,
    *,
    from_stop: Any,
    to_stop: Any,
    row: LegCsvRow,
    directions: list[dict[str, str]],
) -> None:
    existing = conn.execute(
        """
        SELECT id FROM legs
        WHERE from_stop = %s
          AND to_stop = %s
          AND mode = %s
          AND COALESCE(vehicle_type, '') = COALESCE(%s, '')
        LIMIT 1
        """,
        (from_stop, to_stop, row.mode, row.vehicle_type),
    ).fetchone()

    directions_json = json.dumps(directions)
    if existing is not None:
        leg_id = existing["id"]
        conn.execute(
            """
            UPDATE legs
            SET operator = %s,
                vehicle_type = %s,
                fare_basis = %s,
                fare_type = %s,
                official_fare = %s,
                seed_fare_low = %s,
                seed_fare_high = %s,
                typical_minutes = %s,
                distance_km = %s,
                reliability = %s,
                directions = %s::jsonb,
                notes = %s,
                status = 'verified',
                source = 'admin',
                last_verified_at = %s,
                updated_at = now()
            WHERE id = %s
            """,
            (
                row.operator,
                row.vehicle_type,
                row.fare_basis,
                row.fare_type,
                row.official_fare,
                row.seed_fare_low,
                row.seed_fare_high,
                row.typical_minutes,
                row.distance_km,
                row.reliability,
                directions_json,
                row.notes,
                row.last_verified_at,
                leg_id,
            ),
        )
    else:
        inserted = conn.execute(
            """
            INSERT INTO legs (
                from_stop, to_stop, mode, operator, vehicle_type, fare_basis,
                fare_type, official_fare, seed_fare_low, seed_fare_high,
                typical_minutes, distance_km, reliability, directions, notes,
                status, source, last_verified_at
            ) VALUES (
                %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb,
                %s, 'verified', 'admin', %s
            )
            RETURNING id
            """,
            (
                from_stop,
                to_stop,
                row.mode,
                row.operator,
                row.vehicle_type,
                row.fare_basis,
                row.fare_type,
                row.official_fare,
                row.seed_fare_low,
                row.seed_fare_high,
                row.typical_minutes,
                row.distance_km,
                row.reliability,
                directions_json,
                row.notes,
                row.last_verified_at,
            ),
        ).fetchone()
        assert inserted is not None
        leg_id = inserted["id"]

    if row.schedule_type:
        params: dict[str, Any] = {}
        if row.first:
            params["first"] = row.first
        if row.last:
            params["last"] = row.last
        if row.interval_min is not None:
            params["interval_min"] = row.interval_min
        conn.execute(
            """
            INSERT INTO leg_schedules (leg_id, schedule_type, params)
            VALUES (%s, %s, %s::jsonb)
            ON CONFLICT (leg_id) DO UPDATE
            SET schedule_type = EXCLUDED.schedule_type,
                params = EXCLUDED.params
            """,
            (leg_id, row.schedule_type, json.dumps(params)),
        )


def _upsert_leg(conn: Connection, row: LegCsvRow) -> None:
    from_stop = _resolve_stop_id(conn, row.from_name)
    to_stop = _resolve_stop_id(conn, row.to_name)
    if from_stop == to_stop:
        raise ValueError("from_name and to_name must refer to different stops")

    directions = pair_directions(row.directions_en, row.directions_bn)
    _upsert_single_leg(
        conn,
        from_stop=from_stop,
        to_stop=to_stop,
        row=row,
        directions=directions,
    )
    if row.reverse:
        _upsert_single_leg(
            conn,
            from_stop=to_stop,
            to_stop=from_stop,
            row=row,
            directions=[],
        )


def _insert_fare(conn: Connection, row: FareCsvRow) -> bool:
    """Insert an admin fare observation; return False if an exact duplicate exists."""
    from_stop = _resolve_stop_id(conn, row.from_name)
    to_stop = _resolve_stop_id(conn, row.to_name)

    leg = conn.execute(
        """
        SELECT id FROM legs
        WHERE from_stop = %s
          AND to_stop = %s
          AND mode = %s
          AND (%s::text IS NULL OR COALESCE(vehicle_type, '') = %s)
        LIMIT 1
        """,
        (from_stop, to_stop, row.mode, row.vehicle_type, row.vehicle_type),
    ).fetchone()
    if leg is None:
        raise ValueError(
            f"Leg not found for {row.from_name!r} -> {row.to_name!r} ({row.mode})"
        )

    dup = conn.execute(
        """
        SELECT 1 FROM fare_observations
        WHERE leg_id = %s
          AND amount = %s
          AND fare_basis = %s
          AND COALESCE(vehicle_type, '') = COALESCE(%s, '')
          AND COALESCE(time_band, '') = COALESCE(%s, '')
          AND traveled_at = %s
          AND source = 'admin'
        LIMIT 1
        """,
        (
            leg["id"],
            row.amount,
            row.fare_basis,
            row.vehicle_type,
            row.time_band,
            row.traveled_at,
        ),
    ).fetchone()
    if dup is not None:
        return False

    context: dict[str, Any] = {}
    if row.waited_min is not None:
        context["waited_min"] = row.waited_min

    conn.execute(
        """
        INSERT INTO fare_observations (
            leg_id, amount, fare_basis, vehicle_type, time_band,
            traveled_at, source, weight, status, context
        ) VALUES (
            %s, %s, %s, %s, %s, %s, 'admin', 1.0, 'accepted', %s::jsonb
        )
        """,
        (
            leg["id"],
            row.amount,
            row.fare_basis,
            row.vehicle_type,
            row.time_band,
            row.traveled_at,
            json.dumps(context),
        ),
    )
    return True


def _upsert_route_page(conn: Connection, row: RoutePageCsvRow) -> None:
    from_stop = _resolve_stop_id(conn, row.from_name)
    to_stop = _resolve_stop_id(conn, row.to_name)
    conn.execute(
        """
        INSERT INTO route_pages (slug, from_stop, to_stop, title, title_bn, intro, intro_bn)
        VALUES (%s, %s, %s, %s, %s, %s, %s)
        ON CONFLICT (slug) DO UPDATE
        SET from_stop = EXCLUDED.from_stop,
            to_stop = EXCLUDED.to_stop,
            title = EXCLUDED.title,
            title_bn = EXCLUDED.title_bn,
            intro = EXCLUDED.intro,
            intro_bn = EXCLUDED.intro_bn
        """,
        (
            row.slug,
            from_stop,
            to_stop,
            row.title,
            row.title_bn,
            row.intro,
            row.intro_bn,
        ),
    )


def _process_row(conn: Connection, kind: ImportKind, raw_row: dict[str, str | None]) -> bool:
    """Validate and import one CSV row; return False if skipped as duplicate."""
    if kind == "stops":
        _upsert_stop(conn, StopCsvRow.model_validate(raw_row))
        return True
    if kind == "legs":
        _upsert_leg(conn, LegCsvRow.model_validate(raw_row))
        return True
    if kind == "fares":
        return _insert_fare(conn, FareCsvRow.model_validate(raw_row))
    if kind == "route_pages":
        _upsert_route_page(conn, RoutePageCsvRow.model_validate(raw_row))
        return True
    raise ValueError(f"Unsupported import kind: {kind}")


def import_csv_text(conn: Connection, kind: ImportKind, csv_text: str) -> ImportReport:
    """Import CSV text for the given kind without aborting on bad rows."""
    reader = csv.DictReader(io.StringIO(csv_text))
    report = ImportReport(kind=kind)

    for row_number, raw_row in enumerate(reader, start=2):
        report.total_rows += 1
        try:
            with conn.transaction():
                imported = _process_row(conn, kind, raw_row)
            if imported:
                report.imported += 1
            else:
                report.skipped_duplicates += 1
        except (ValidationError, ValueError, psycopg.Error) as exc:
            report.errors.append(ImportRowError(row_number=row_number, message=str(exc)))

    return report


def import_csv_file(conn: Connection, kind: ImportKind, file_path: Path) -> ImportReport:
    """Read a UTF-8 CSV file and import all rows."""
    text = file_path.read_text(encoding="utf-8-sig")
    return import_csv_text(conn, kind, text)


def format_report(report: ImportReport) -> str:
    """Format a human-readable summary and per-row error report."""
    lines = [
        (
            f"Import [{report.kind}]: total={report.total_rows}, "
            f"imported={report.imported}, duplicates={report.skipped_duplicates}, "
            f"errors={len(report.errors)}"
        )
    ]
    for err in report.errors:
        lines.append(f"  Row {err.row_number}: {err.message}")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Import Gantavya seed CSVs.")
    parser.add_argument(
        "--kind",
        required=True,
        choices=["stops", "legs", "fares", "route_pages"],
        help="CSV kind to import",
    )
    parser.add_argument("--file", required=True, type=Path, help="Path to CSV file")
    args = parser.parse_args(argv)

    if not args.file.exists():
        print(f"Error: file not found: {args.file}", file=sys.stderr)
        return 1

    database_url = get_settings().database_url
    if not database_url:
        print("Error: DATABASE_URL is not set", file=sys.stderr)
        return 1

    with psycopg.connect(
        database_url,
        prepare_threshold=None,
        row_factory=dict_row,
    ) as conn:
        report = import_csv_file(conn, args.kind, args.file)

    print(format_report(report))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
