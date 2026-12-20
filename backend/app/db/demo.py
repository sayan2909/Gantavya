import csv
import json
import uuid
from contextlib import nullcontext
from datetime import UTC, datetime
from difflib import SequenceMatcher
from pathlib import Path
from typing import Any

from app.services.fares import LegInput, ObservationInput, aggregate_leg_fare
from app.services.imports import (
    FareCsvRow,
    LegCsvRow,
    RoutePageCsvRow,
    StopCsvRow,
    build_search_text,
    pair_directions,
)
from app.services.routing import haversine_m

DEFAULT_SEED_DIR = Path(__file__).resolve().parents[2] / "db" / "seed"


class _DemoResult:
    def __init__(self, rows: list[dict[str, Any]]) -> None:
        self._rows = rows

    def fetchall(self) -> list[dict[str, Any]]:
        return self._rows

    def fetchone(self) -> dict[str, Any] | None:
        return self._rows[0] if self._rows else None


def _det_uuid(key: str) -> str:
    return str(uuid.uuid5(uuid.NAMESPACE_DNS, f"gantavya.demo.{key}"))


class DemoConnection:
    """In-memory connection backed by backend/db/seed/*.csv for local no-DB demos."""

    def __init__(self, seed_dir: Path = DEFAULT_SEED_DIR) -> None:
        self.stops: dict[str, dict[str, Any]] = {}
        self.stops_by_name: dict[str, str] = {}
        self.legs: dict[str, dict[str, Any]] = {}
        self.leg_schedules: dict[str, dict[str, Any]] = {}
        self.fare_observations: list[dict[str, Any]] = []
        self.leg_fares: dict[str, dict[str, Any]] = {}
        self.transfers: list[dict[str, Any]] = []
        self.route_pages: dict[str, dict[str, Any]] = {}
        self.shared_journeys: dict[str, dict[str, Any]] = {}
        self.trip_feedback: list[dict[str, Any]] = []
        self.reports: list[dict[str, Any]] = []
        self.audit_log: list[dict[str, Any]] = []
        self.users: dict[str, dict[str, Any]] = {}
        self.email_otps: list[dict[str, Any]] = []
        self.refresh_tokens: list[dict[str, Any]] = []
        self.saved_trips: list[dict[str, Any]] = []
        self.state_rates: list[dict[str, Any]] = [
            {"region_code": "IN", "mode": "auto", "base": 25.0, "per_km": 12.0, "min_fare": 30.0},
            {
                "region_code": "IN",
                "mode": "bike_taxi",
                "base": 15.0,
                "per_km": 7.0,
                "min_fare": 20.0,
            },
            {
                "region_code": "IN",
                "mode": "yellow_taxi",
                "base": 30.0,
                "per_km": 16.0,
                "min_fare": 40.0,
            },
            {
                "region_code": "IN",
                "mode": "app_cab",
                "base": 40.0,
                "per_km": 15.0,
                "min_fare": 60.0,
            },
            {"region_code": "WB", "mode": "auto", "base": 15.0, "per_km": 10.0, "min_fare": 15.0},
            {
                "region_code": "WB",
                "mode": "bike_taxi",
                "base": 15.0,
                "per_km": 7.0,
                "min_fare": 20.0,
            },
            {
                "region_code": "WB",
                "mode": "yellow_taxi",
                "base": 30.0,
                "per_km": 15.0,
                "min_fare": 30.0,
            },
            {
                "region_code": "WB",
                "mode": "app_cab",
                "base": 45.0,
                "per_km": 16.0,
                "min_fare": 70.0,
            },
        ]
        self._load_seed(seed_dir)

    def transaction(self) -> nullcontext[None]:
        return nullcontext()

    def _load_seed(self, seed_dir: Path) -> None:
        if not seed_dir.exists():
            return

        stops_path = seed_dir / "stops.csv"
        if stops_path.exists():
            with stops_path.open(encoding="utf-8-sig", newline="") as f:
                for raw in csv.DictReader(f):
                    row = StopCsvRow.model_validate(raw)
                    sid = _det_uuid(f"stop:{row.zone}:{row.name.lower()}")
                    self.stops[sid] = {
                        "id": sid,
                        "name": row.name,
                        "name_bn": row.name_bn,
                        "aliases": row.aliases,
                        "search_text": build_search_text(row.name, row.name_bn, row.aliases),
                        "type": row.type,
                        "lat": row.lat,
                        "lng": row.lng,
                        "landmark_hint": row.landmark_hint,
                        "landmark_hint_bn": row.landmark_hint_bn,
                        "photo_urls": row.photo_urls,
                        "zone": row.zone,
                        "region_code": row.region_code,
                        "status": "verified",
                        "created_by": None,
                        "last_verified_at": row.last_verified_at or datetime.now(UTC),
                    }
                    self.stops_by_name[row.name.lower()] = sid

        legs_path = seed_dir / "legs.csv"
        if legs_path.exists():
            with legs_path.open(encoding="utf-8-sig", newline="") as f:
                for raw in csv.DictReader(f):
                    row = LegCsvRow.model_validate(raw)
                    from_id = self.stops_by_name.get(row.from_name.lower())
                    to_id = self.stops_by_name.get(row.to_name.lower())
                    if not from_id or not to_id:
                        continue
                    directions = pair_directions(row.directions_en, row.directions_bn)
                    self._add_seed_leg(from_id, to_id, row, directions)
                    if row.reverse:
                        self._add_seed_leg(to_id, from_id, row, [])

        fares_path = seed_dir / "fares.csv"
        if fares_path.exists():
            with fares_path.open(encoding="utf-8-sig", newline="") as f:
                for idx, raw in enumerate(csv.DictReader(f), start=1):
                    row = FareCsvRow.model_validate(raw)
                    from_id = self.stops_by_name.get(row.from_name.lower())
                    to_id = self.stops_by_name.get(row.to_name.lower())
                    if not from_id or not to_id:
                        continue
                    leg = next(
                        (
                            lg
                            for lg in self.legs.values()
                            if lg["from_stop"] == from_id
                            and lg["to_stop"] == to_id
                            and lg["mode"] == row.mode
                        ),
                        None,
                    )
                    if leg is None:
                        continue
                    self.fare_observations.append(
                        {
                            "id": _det_uuid(f"fare:{idx}"),
                            "leg_id": leg["id"],
                            "amount": row.amount,
                            "fare_basis": row.fare_basis,
                            "vehicle_type": row.vehicle_type,
                            "time_band": row.time_band,
                            "traveled_at": row.traveled_at,
                            "source": "community",
                            "device_id": f"seed-dev-{idx}",
                            "weight": 0.3,
                            "status": "accepted",
                            "context": {"waited_min": row.waited_min}
                            if row.waited_min is not None
                            else {},
                            "user_id": None,
                            "created_at": row.traveled_at,
                        }
                    )

        rp_path = seed_dir / "route_pages.csv"
        if rp_path.exists():
            with rp_path.open(encoding="utf-8-sig", newline="") as f:
                for raw in csv.DictReader(f):
                    row = RoutePageCsvRow.model_validate(raw)
                    from_id = self.stops_by_name.get(row.from_name.lower())
                    to_id = self.stops_by_name.get(row.to_name.lower())
                    if not from_id or not to_id:
                        continue
                    self.route_pages[row.slug] = {
                        "slug": row.slug,
                        "from_stop": from_id,
                        "to_stop": to_id,
                        "title": row.title,
                        "title_bn": row.title_bn,
                        "intro": row.intro,
                        "intro_bn": row.intro_bn,
                    }

        self._recompute_leg_fares(list(self.legs.keys()))

    def _add_seed_leg(
        self,
        from_id: str,
        to_id: str,
        row: LegCsvRow,
        directions: list[dict[str, str]],
    ) -> None:
        lid = _det_uuid(f"leg:{from_id}:{to_id}:{row.mode}:{row.vehicle_type or ''}")
        self.legs[lid] = {
            "id": lid,
            "from_stop": from_id,
            "to_stop": to_id,
            "mode": row.mode,
            "operator": row.operator,
            "vehicle_type": row.vehicle_type,
            "fare_basis": row.fare_basis,
            "fare_type": row.fare_type,
            "official_fare": row.official_fare,
            "seed_fare_low": row.seed_fare_low,
            "seed_fare_high": row.seed_fare_high,
            "typical_minutes": row.typical_minutes,
            "distance_km": row.distance_km,
            "reliability": row.reliability,
            "directions": directions,
            "notes": row.notes,
            "status": "verified",
            "created_by": None,
            "last_verified_at": row.last_verified_at or datetime.now(UTC),
        }
        if row.schedule_type:
            sched_params: dict[str, Any] = {}
            if row.first:
                sched_params["first"] = row.first
            if row.last:
                sched_params["last"] = row.last
            if row.interval_min is not None:
                sched_params["interval_min"] = row.interval_min
            self.leg_schedules[lid] = {
                "schedule_type": row.schedule_type,
                "params": sched_params,
            }

    def _recompute_leg_fares(self, leg_ids: list[str]) -> None:
        now = datetime.now(UTC)
        for lid in leg_ids:
            leg = self.legs.get(lid)
            if not leg:
                continue
            obs = [
                ObservationInput(
                    id=o["id"],
                    leg_id=o["leg_id"],
                    amount=float(o["amount"]),
                    fare_basis=o["fare_basis"],
                    traveled_at=o["traveled_at"],
                    source=o["source"],
                    device_id=o.get("device_id"),
                    status=o["status"],
                    waited_min=(o.get("context") or {}).get("waited_min"),
                    user_id=o.get("user_id"),
                    weight=o.get("weight"),
                )
                for o in self.fare_observations
                if o["leg_id"] == lid and o["status"] == "accepted"
            ]
            res = aggregate_leg_fare(
                LegInput(
                    id=lid,
                    fare_basis=leg["fare_basis"],
                    fare_type=leg["fare_type"],
                    official_fare=leg.get("official_fare"),
                    seed_fare_low=leg.get("seed_fare_low"),
                    seed_fare_high=leg.get("seed_fare_high"),
                ),
                obs,
                now=now,
            )
            self.leg_fares[lid] = {
                "leg_id": lid,
                "median": res.median,
                "low": res.low,
                "high": res.high,
                "n_reports": res.n_reports,
                "n_distinct_reporters": res.n_distinct_reporters,
                "confidence": res.confidence,
                "possible_change": res.possible_change,
                "median_wait_min": res.median_wait_min,
            }

    def _enriched_leg(self, leg: dict[str, Any]) -> dict[str, Any]:
        fs = self.stops[leg["from_stop"]]
        ts = self.stops[leg["to_stop"]]
        lf = self.leg_fares.get(leg["id"], {})
        ls = self.leg_schedules.get(leg["id"], {})
        return {
            **leg,
            "from_id": fs["id"],
            "from_name": fs["name"],
            "from_name_bn": fs.get("name_bn"),
            "from_lat": fs["lat"],
            "from_lng": fs["lng"],
            "from_landmark_hint": fs.get("landmark_hint"),
            "from_landmark_hint_bn": fs.get("landmark_hint_bn"),
            "to_id": ts["id"],
            "to_name": ts["name"],
            "to_name_bn": ts.get("name_bn"),
            "to_lat": ts["lat"],
            "to_lng": ts["lng"],
            "to_landmark_hint": ts.get("landmark_hint"),
            "to_landmark_hint_bn": ts.get("landmark_hint_bn"),
            "lf_median": lf.get("median"),
            "lf_low": lf.get("low"),
            "lf_high": lf.get("high"),
            "lf_n_reports": lf.get("n_reports", 0),
            "lf_confidence": lf.get("confidence"),
            "lf_possible_change": lf.get("possible_change", False),
            "lf_median_wait_min": lf.get("median_wait_min"),
            "ls_schedule_type": ls.get("schedule_type"),
            "ls_params": ls.get("params", {}),
            "current_median": lf.get("median"),
        }

    def execute(self, sql: str, params: tuple[Any, ...] = ()) -> _DemoResult:
        n = " ".join(sql.split())

        if "similarity(search_text" in n:
            query = str(params[2]).lower()
            scored: list[tuple[int, float, dict[str, Any]]] = []
            for s in self.stops.values():
                if s["status"] != "verified":
                    continue
                prefix = s["name"].lower().startswith(query) or s["search_text"].startswith(query)
                contains = query in s["search_text"]
                sim = max(
                    (SequenceMatcher(None, query, tok).ratio() for tok in s["search_text"].split()),
                    default=0.0,
                )
                if prefix or contains or sim >= 0.6:
                    scored.append((0 if prefix else (1 if contains else 2), -sim, s))
            scored.sort(key=lambda item: (item[0], item[1], item[2]["name"]))
            return _DemoResult([item[2] for item in scored[: int(params[6])]])

        if "ST_DWithin(" in n:
            lng, lat = float(params[0]), float(params[1])
            radius = float(params[4])
            stop_type = params[5]
            found = []
            for s in self.stops.values():
                if s["status"] != "verified":
                    continue
                if stop_type is not None and s["type"] != stop_type:
                    continue
                dist = haversine_m(lat, lng, float(s["lat"]), float(s["lng"]))
                if dist <= radius:
                    found.append({**s, "distance_m": dist})
            found.sort(key=lambda row: row["distance_m"])
            return _DemoResult(found[: int(params[7])])

        if "FROM stops WHERE id = %s" in n:
            s = self.stops.get(str(params[0]))
            if s and ("status = 'verified'" not in n or s["status"] == "verified"):
                return _DemoResult([s])
            return _DemoResult([])

        if "FROM legs l JOIN stops ts" in n and "WHERE l.from_stop = %s" in n:
            sid = str(params[0])
            rows = [
                self._enriched_leg(lg)
                for lg in self.legs.values()
                if lg["from_stop"] == sid and lg["status"] == "verified"
            ]
            return _DemoResult(rows)

        if "AS stops_count" in n:
            return _DemoResult(
                [
                    {
                        "stops_count": sum(
                            1 for s in self.stops.values() if s["status"] == "verified"
                        ),
                        "legs_count": sum(
                            1 for lg in self.legs.values() if lg["status"] == "verified"
                        ),
                        "fare_observations_count": sum(
                            1 for o in self.fare_observations if o["status"] == "accepted"
                        ),
                        "route_pages_count": len(self.route_pages),
                    }
                ]
            )

        if (
            "FROM fare_observations fo JOIN legs l ON l.id = fo.leg_id" in n
            and "WHERE l.from_stop = %s" in n
        ):
            sid = str(params[0])
            leg_ids = {lg["id"] for lg in self.legs.values() if lg["from_stop"] == sid}
            rows = [
                o
                for o in reversed(self.fare_observations)
                if o["leg_id"] in leg_ids and o["status"] == "accepted"
            ]
            return _DemoResult(rows[: int(params[1])])

        if "FROM legs l JOIN stops fs" in n and "WHERE l.id = %s" in n:
            lg = self.legs.get(str(params[0]))
            if lg and lg["status"] == "verified":
                return _DemoResult([self._enriched_leg(lg)])
            return _DemoResult([])

        if "FROM fare_observations WHERE leg_id = %s AND status = 'accepted'" in n:
            lid = str(params[0])
            rows = [
                o
                for o in reversed(self.fare_observations)
                if o["leg_id"] == lid and o["status"] == "accepted"
            ]
            return _DemoResult(rows[: int(params[1])])

        if "GROUP BY s.id ORDER BY outgoing_leg_count" in n:
            hubs = []
            for s in self.stops.values():
                if (
                    s["status"] == "verified"
                    and s["type"] in {"station", "airport", "bus_terminus"}
                ):
                    cnt = sum(
                        1
                        for lg in self.legs.values()
                        if lg["from_stop"] == s["id"] and lg["status"] == "verified"
                    )
                    hubs.append({**s, "outgoing_leg_count": cnt})
            hubs.sort(key=lambda r: (-r["outgoing_leg_count"], r["name"]))
            return _DemoResult(hubs)

        if "GROUP BY 1" in n and "FROM legs l" in n:
            counts: dict[str, int] = {}
            for lid, lg in self.legs.items():
                if lg["status"] != "verified":
                    continue
                conf = self.leg_fares.get(lid, {}).get("confidence") or (
                    "official"
                    if lg["fare_type"] in {"fixed", "tariff_card"} and lg.get("official_fare")
                    else "unverified"
                )
                counts[conf] = counts.get(conf, 0) + 1
            return _DemoResult([{"confidence": k, "cnt": v} for k, v in counts.items()])

        if "FROM stops WHERE status = 'verified'" in n:
            return _DemoResult([s for s in self.stops.values() if s["status"] == "verified"])

        if "l.from_stop::text AS from_stop" in n:
            return _DemoResult(
                [self._enriched_leg(lg) for lg in self.legs.values() if lg["status"] == "verified"]
            )

        if "FROM transfers" in n:
            return _DemoResult(self.transfers)

        if "FROM state_rates" in n:
            region = str(params[0])
            modes = set(params[1])
            return _DemoResult(
                [
                    r
                    for r in self.state_rates
                    if r["region_code"] in {region, "IN"} and r["mode"] in modes
                ]
            )

        if "FROM legs l LEFT JOIN leg_fares lf ON lf.leg_id = l.id WHERE l.id = %s" in n:
            lg = self.legs.get(str(params[0]))
            return _DemoResult([self._enriched_leg(lg)] if lg else [])

        if "FROM legs l LEFT JOIN leg_fares lf ON lf.leg_id = l.id WHERE l.id = ANY" in n:
            lids = {str(x) for x in params[0]}
            return _DemoResult(
                [self._enriched_leg(self.legs[lid]) for lid in lids if lid in self.legs]
            )

        if "FROM legs l LEFT JOIN leg_fares" in n:
            return _DemoResult([self._enriched_leg(lg) for lg in self.legs.values()])

        if "FROM fare_observations WHERE leg_id = %s AND device_id = %s" in n:
            lid, dev = str(params[0]), str(params[1])
            today = datetime.now(UTC).date()
            matches = [
                o
                for o in self.fare_observations
                if o["leg_id"] == lid
                and o.get("device_id") == dev
                and o["created_at"].date() == today
            ]
            return _DemoResult(matches[:1])

        if n.startswith("INSERT INTO fare_observations"):
            obs_id = str(uuid.uuid4())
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
                    "context": json.loads(str(params[9])),
                    "user_id": str(params[10]) if len(params) > 10 and params[10] else None,
                    "created_at": datetime.now(UTC),
                }
            )
            return _DemoResult([])

        if n.startswith("INSERT INTO trip_feedback"):
            fid = str(uuid.uuid4())
            self.trip_feedback.append({"id": fid})
            return _DemoResult([{"id": fid}])

        if n.startswith("INSERT INTO reports"):
            rid = str(uuid.uuid4())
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
            return _DemoResult([{"id": rid}])

        if "SELECT 1 FROM shared_journeys WHERE code = %s" in n:
            return _DemoResult([{"1": 1}] if str(params[0]) in self.shared_journeys else [])

        if n.startswith("INSERT INTO shared_journeys"):
            self.shared_journeys[str(params[0])] = {
                "code": str(params[0]),
                "journey_snapshot": json.loads(str(params[1])),
                "created_at": datetime.now(UTC),
            }
            return _DemoResult([])

        if "FROM shared_journeys WHERE code = %s" in n:
            row = self.shared_journeys.get(str(params[0]))
            return _DemoResult([row] if row else [])

        if "FROM route_pages rp" in n:
            if "WHERE rp.slug = %s" in n:
                rp = self.route_pages.get(str(params[0]))
                return _DemoResult([self._enrich_route_page(rp)] if rp else [])
            return _DemoResult([self._enrich_route_page(rp) for rp in self.route_pages.values()])

        if "FROM fare_observations fo JOIN legs l" in n and "WHERE fo.status = 'held'" in n:
            held = []
            for o in self.fare_observations:
                if o["status"] != "held":
                    continue
                lg = self.legs.get(o["leg_id"])
                fs = self.stops.get(lg["from_stop"]) if lg else None
                ts = self.stops.get(lg["to_stop"]) if lg else None
                held.append(
                    {
                        **o,
                        "from_name": fs["name"] if fs else None,
                        "to_name": ts["name"] if ts else None,
                        "mode": lg["mode"] if lg else None,
                    }
                )
            return _DemoResult(held)

        if "FROM reports WHERE status = 'open'" in n:
            return _DemoResult([r for r in self.reports if r["status"] == "open"])

        if (
            "SELECT id::text AS id, leg_id::text AS leg_id, amount, status FROM fare_observations"
            in n
        ):
            fid = str(params[0])
            row = next((o for o in self.fare_observations if o["id"] == fid), None)
            return _DemoResult([row] if row else [])

        if n.startswith("UPDATE fare_observations SET status = %s"):
            status, fid = str(params[0]), str(params[1])
            for o in self.fare_observations:
                if o["id"] == fid:
                    o["status"] = status
            return _DemoResult([])

        if "FROM fare_observations WHERE leg_id = ANY" in n:
            lids = {str(x) for x in params[0]}
            return _DemoResult(
                [
                    o
                    for o in self.fare_observations
                    if o["leg_id"] in lids and o["status"] == "accepted"
                ]
            )

        if "FROM fare_observations WHERE status = 'accepted'" in n:
            return _DemoResult([o for o in self.fare_observations if o["status"] == "accepted"])

        if n.startswith("INSERT INTO leg_fares"):
            self.leg_fares[str(params[0])] = {
                "leg_id": str(params[0]),
                "median": params[1],
                "low": params[2],
                "high": params[3],
                "n_reports": params[4],
                "n_distinct_reporters": params[5],
                "confidence": params[6],
                "possible_change": params[7],
                "median_wait_min": params[8],
            }
            return _DemoResult([])

        if "SELECT id::text AS id, kind, status FROM reports" in n:
            rid = str(params[0])
            row = next((r for r in self.reports if r["id"] == rid), None)
            return _DemoResult([row] if row else [])

        if n.startswith("UPDATE reports SET status = %s"):
            status, rid = str(params[0]), str(params[1])
            for r in self.reports:
                if r["id"] == rid:
                    r["status"] = status
            return _DemoResult([])

        if n.startswith("INSERT INTO audit_log"):
            self.audit_log.append({"actor": params[0], "action": params[1]})
            return _DemoResult([])

        # Auth / Users / OTP / Refresh / Saved trips
        if "UPDATE email_otps SET consumed_at = now() WHERE email = %s" in n:
            for row in self.email_otps:
                if row["email"] == str(params[0]) and row["consumed_at"] is None:
                    row["consumed_at"] = datetime.now(UTC)
            return _DemoResult([])

        if n.startswith("INSERT INTO email_otps"):
            self.email_otps.append(
                {
                    "id": str(uuid.uuid4()),
                    "email": str(params[0]),
                    "code_hash": str(params[1]),
                    "expires_at": params[2],
                    "attempts": 0,
                    "consumed_at": None,
                    "ip": params[3],
                }
            )
            return _DemoResult([])

        if "FROM email_otps WHERE email = %s" in n:
            now = datetime.now(UTC)
            matches = [
                r
                for r in reversed(self.email_otps)
                if r["email"] == str(params[0])
                and r["consumed_at"] is None
                and r["expires_at"] > now
            ]
            return _DemoResult(matches[:1])

        if n.startswith("UPDATE email_otps SET attempts = %s"):
            attempts, _, max_attempts, oid = params
            for r in self.email_otps:
                if r["id"] == str(oid):
                    r["attempts"] = int(attempts)
                    if int(attempts) >= int(max_attempts):
                        r["consumed_at"] = datetime.now(UTC)
            return _DemoResult([])

        if n.startswith("UPDATE email_otps SET consumed_at = now() WHERE id ="):
            for r in self.email_otps:
                if r["id"] == str(params[0]):
                    r["consumed_at"] = datetime.now(UTC)
            return _DemoResult([])

        if "FROM users WHERE email = %s" in n:
            u = next((x for x in self.users.values() if x["email"] == str(params[0])), None)
            return _DemoResult([u] if u else [])

        if "FROM users WHERE id = %s" in n:
            u = self.users.get(str(params[0]))
            return _DemoResult([u] if u else [])

        if n.startswith("INSERT INTO users"):
            uid = str(uuid.uuid4())
            user = {
                "id": uid,
                "google_sub": params[0],
                "email": str(params[1]),
                "display_name": None,
                "language": "en",
                "role": str(params[2]),
                "trust_score": 1.0,
                "banned": False,
                "consent_at": params[3],
            }
            self.users[uid] = user
            return _DemoResult([user])

        if n.startswith("UPDATE users SET display_name = %s"):
            disp, lang, uid = params[0], params[1], str(params[2])
            if uid in self.users:
                self.users[uid]["display_name"] = disp
                self.users[uid]["language"] = lang
                return _DemoResult([self.users[uid]])
            return _DemoResult([])

        if n.startswith("INSERT INTO refresh_tokens"):
            self.refresh_tokens.append(
                {
                    "id": str(uuid.uuid4()),
                    "user_id": str(params[0]),
                    "token_hash": str(params[1]),
                    "expires_at": params[2],
                    "revoked_at": None,
                }
            )
            return _DemoResult([])

        if "FROM refresh_tokens rt JOIN users u" in n:
            now = datetime.now(UTC)
            rt = next(
                (
                    r
                    for r in self.refresh_tokens
                    if r["token_hash"] == str(params[0])
                    and r["revoked_at"] is None
                    and r["expires_at"] > now
                ),
                None,
            )
            if rt and rt["user_id"] in self.users:
                return _DemoResult([{**self.users[rt["user_id"]], "token_id": rt["id"]}])
            return _DemoResult([])

        if n.startswith("UPDATE refresh_tokens SET revoked_at = now() WHERE id ="):
            for r in self.refresh_tokens:
                if r["id"] == str(params[0]):
                    r["revoked_at"] = datetime.now(UTC)
            return _DemoResult([])

        if n.startswith("UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash ="):
            for r in self.refresh_tokens:
                if r["token_hash"] == str(params[0]):
                    r["revoked_at"] = datetime.now(UTC)
            return _DemoResult([])

        if n.startswith("INSERT INTO saved_trips"):
            uid, journey_json, shash = str(params[0]), str(params[1]), str(params[2])
            existing = next(
                (
                    t
                    for t in self.saved_trips
                    if t["user_id"] == uid and t["snapshot_hash"] == shash
                ),
                None,
            )
            if existing is None:
                existing = {
                    "id": str(uuid.uuid4()),
                    "user_id": uid,
                    "journey": json.loads(journey_json),
                    "snapshot_hash": shash,
                    "created_at": datetime.now(UTC),
                }
                self.saved_trips.append(existing)
            return _DemoResult([existing])

        if n.startswith("SELECT") and "FROM saved_trips" in n:
            return _DemoResult([t for t in self.saved_trips if t["user_id"] == str(params[0])])

        if n.startswith("DELETE FROM saved_trips WHERE id = %s"):
            tid, uid = str(params[0]), str(params[1])
            found = next(
                (t for t in self.saved_trips if t["id"] == tid and t["user_id"] == uid),
                None,
            )
            if found:
                self.saved_trips.remove(found)
                return _DemoResult([{"id": tid}])
            return _DemoResult([])

        if n.startswith("DELETE FROM saved_trips WHERE user_id = %s"):
            self.saved_trips = [t for t in self.saved_trips if t["user_id"] != str(params[0])]
            return _DemoResult([])

        if n.startswith("DELETE FROM users WHERE id = %s"):
            self.users.pop(str(params[0]), None)
            return _DemoResult([])

        if n.startswith("INSERT INTO stops"):
            sid = str(uuid.uuid4())
            self.stops[sid] = {
                "id": sid,
                "name": str(params[0]),
                "name_bn": params[1],
                "aliases": list(params[2]),
                "search_text": str(params[3]),
                "type": str(params[4]),
                "lng": float(params[5]),
                "lat": float(params[6]),
                "landmark_hint": params[7],
                "landmark_hint_bn": params[8],
                "photo_urls": [],
                "zone": str(params[9]),
                "region_code": str(params[10]),
                "status": "pending",
                "created_by": str(params[11]),
            }
            return _DemoResult([{"id": sid}])

        if n.startswith("INSERT INTO legs"):
            lid = str(uuid.uuid4())
            self.legs[lid] = {
                "id": lid,
                "from_stop": str(params[0]),
                "to_stop": str(params[1]),
                "mode": str(params[2]),
                "operator": params[3],
                "vehicle_type": params[4],
                "fare_basis": str(params[5]),
                "fare_type": str(params[6]),
                "seed_fare_low": params[7],
                "seed_fare_high": params[8],
                "typical_minutes": int(params[9]),
                "notes": params[10],
                "status": "pending",
                "reliability": 0.8,
                "directions": [],
                "created_by": str(params[11]),
            }
            return _DemoResult([{"id": lid}])

        return _DemoResult([])

    def _enrich_route_page(self, rp: dict[str, Any]) -> dict[str, Any]:
        fs = self.stops[rp["from_stop"]]
        ts = self.stops[rp["to_stop"]]
        return {
            **rp,
            "from_name": fs["name"],
            "from_name_bn": fs.get("name_bn"),
            "to_name": ts["name"],
            "to_name_bn": ts.get("name_bn"),
        }


_demo_conn: DemoConnection | None = None


def get_demo_conn() -> DemoConnection:
    global _demo_conn
    if _demo_conn is None:
        _demo_conn = DemoConnection()
    return _demo_conn
