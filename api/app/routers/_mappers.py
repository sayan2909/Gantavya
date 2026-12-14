from datetime import datetime
from typing import Any

from app.schemas.common import Confidence, Lang, LegFare, LegScheduleInfo, StopRef
from app.schemas.reads import FareObservationItem


def format_iso(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.isoformat()
    return str(value)


def pick_localized_hint(en_val: str | None, bn_val: str | None, lang: Lang) -> str | None:
    if lang == "bn":
        return bn_val or en_val
    return en_val


def build_stop_ref(row: dict[str, Any], *, prefix: str = "", lang: Lang = "en") -> StopRef:
    return StopRef(
        id=str(row[f"{prefix}id"]) if row.get(f"{prefix}id") is not None else None,
        name=str(row[f"{prefix}name"]),
        name_bn=row.get(f"{prefix}name_bn"),
        lat=float(row[f"{prefix}lat"]),
        lng=float(row[f"{prefix}lng"]),
        landmark_hint=pick_localized_hint(
            row.get(f"{prefix}landmark_hint"),
            row.get(f"{prefix}landmark_hint_bn"),
            lang,
        ),
    )


def build_leg_fare(row: dict[str, Any]) -> LegFare | None:
    basis = row["fare_basis"]
    fare_type = row["fare_type"]
    last_verified = format_iso(row.get("last_verified_at"))

    if row.get("lf_confidence") is not None:
        confidence: Confidence = row["lf_confidence"]
        return LegFare(
            median=float(row["lf_median"]) if row.get("lf_median") is not None else None,
            low=float(row["lf_low"]) if row.get("lf_low") is not None else None,
            high=float(row["lf_high"]) if row.get("lf_high") is not None else None,
            basis=basis,
            type=fare_type,
            confidence=confidence,
            n_reports=int(row.get("lf_n_reports") or 0),
            possible_change=bool(row.get("lf_possible_change") or False),
            last_verified_at=last_verified,
        )

    if fare_type in {"fixed", "tariff_card"} and row.get("official_fare") is not None:
        official = float(row["official_fare"])
        return LegFare(
            median=official,
            low=official,
            high=official,
            basis=basis,
            type=fare_type,
            confidence="official",
            n_reports=0,
            possible_change=False,
            last_verified_at=last_verified,
        )

    if row.get("seed_fare_low") is not None and row.get("seed_fare_high") is not None:
        low = float(row["seed_fare_low"])
        high = float(row["seed_fare_high"])
        return LegFare(
            median=round((low + high) / 2.0, 2),
            low=low,
            high=high,
            basis=basis,
            type=fare_type,
            confidence="unverified",
            n_reports=0,
            possible_change=False,
            last_verified_at=last_verified,
        )

    return None


def build_schedule(row: dict[str, Any]) -> LegScheduleInfo | None:
    if not row.get("ls_schedule_type"):
        return None
    return LegScheduleInfo(
        schedule_type=str(row["ls_schedule_type"]),
        params=dict(row.get("ls_params") or {}),
    )


def build_fare_observation_item(row: dict[str, Any]) -> FareObservationItem:
    return FareObservationItem(
        id=str(row["id"]),
        leg_id=str(row["leg_id"]),
        amount=float(row["amount"]),
        fare_basis=row["fare_basis"],
        vehicle_type=row.get("vehicle_type"),
        time_band=row.get("time_band"),
        traveled_at=format_iso(row["traveled_at"]) or "",
        source=str(row["source"]),
    )


def localize_directions(raw_directions: Any, lang: Lang) -> list[str]:
    if not isinstance(raw_directions, list):
        return []
    out: list[str] = []
    for item in raw_directions:
        if isinstance(item, dict):
            text = (item.get("bn") or item.get("en")) if lang == "bn" else item.get("en")
            if text:
                out.append(str(text))
        elif isinstance(item, str) and item:
            out.append(item)
    return out
