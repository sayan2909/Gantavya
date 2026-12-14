from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from statistics import median as std_median
from typing import Any

from psycopg import Connection

from app.schemas.common import Confidence

WINDOW_DAYS = 180
RECENT_CHANGE_DAYS = 21
OFFICIAL_CHANGE_DAYS = 30
OFFICIAL_DIFF_THRESHOLD = 0.15
OFFICIAL_DIFF_MIN_REPORTS = 3
DECAY_HALF_LIFE_DAYS = 90.0
WEIGHT_ANON_COMMUNITY = 0.3
WEIGHT_TRUSTED = 1.0
SANITY_MIN_RATIO = 0.3
SANITY_MAX_RATIO = 3.0
IQR_MULTIPLIER = 1.5
IQR_MIN_OBS = 5
SPREAD_MAX_RATIO = 0.5
GOOD_MIN_REPORTERS = 3
STRONG_MIN_REPORTERS = 6
STRONG_MIN_NON_ADMIN = 3
CHANGE_MIN_REPORTS = 3
CHANGE_MAX_BAND_RATIO = 0.2
CHANGE_DIFF_RATIO = 0.15
OFFICIAL_FARE_TYPES = frozenset({"fixed", "tariff_card"})
TRUST_BASE = 1.0
TRUST_MIN = 0.1
TRUST_MAX = 2.0
TRUST_GOOD_STEP = 0.05
TRUST_REJECT_PENALTY = 0.2
TRUST_ACCURACY_BAND = 0.15


@dataclass(frozen=True)
class LegInput:
    id: str
    fare_basis: str
    fare_type: str
    official_fare: float | None = None
    seed_fare_low: float | None = None
    seed_fare_high: float | None = None
    current_median: float | None = None


@dataclass(frozen=True)
class ObservationInput:
    id: str
    leg_id: str
    amount: float
    fare_basis: str
    traveled_at: datetime
    source: str
    device_id: str | None = None
    status: str = "accepted"
    waited_min: float | None = None
    user_id: str | None = None
    weight: float | None = None


@dataclass(frozen=True)
class FareAggregationResult:
    leg_id: str
    median: float | None
    low: float | None
    high: float | None
    n_reports: int
    n_distinct_reporters: int
    confidence: Confidence
    possible_change: bool
    median_wait_min: float | None
    held_observation_ids: list[str] = field(default_factory=list)
    create_fare_change_report: bool = False


def _ensure_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=UTC)


def compute_observation_weight(obs: ObservationInput, now: datetime) -> float:
    """Compute time-decayed weight for an observation."""
    age_days = max(0.0, (_ensure_utc(now) - _ensure_utc(obs.traveled_at)).total_seconds() / 86400.0)
    decay = 0.5 ** (age_days / DECAY_HALF_LIFE_DAYS)
    if obs.source in {"admin", "trip_feedback"}:
        base = WEIGHT_TRUSTED
    elif obs.user_id is not None and obs.weight is not None:
        base = float(obs.weight)
    else:
        base = WEIGHT_ANON_COMMUNITY
    return base * decay


def weighted_median(pairs: list[tuple[float, float]]) -> float:
    """Compute weighted median from (value, weight) pairs."""
    if not pairs:
        raise ValueError("Cannot compute weighted median of empty sequence")
    sorted_pairs = sorted(pairs, key=lambda item: item[0])
    total_weight = sum(w for _, w in sorted_pairs)
    if total_weight <= 0:
        return float(std_median([v for v, _ in sorted_pairs]))

    midpoint = total_weight / 2.0
    cumulative = 0.0
    for idx, (val, weight) in enumerate(sorted_pairs):
        cumulative += weight
        if cumulative > midpoint:
            return float(val)
        if cumulative == midpoint and idx + 1 < len(sorted_pairs):
            return float((val + sorted_pairs[idx + 1][0]) / 2.0)
    return float(sorted_pairs[-1][0])


def percentile(sorted_values: list[float], p: float) -> float:
    """Compute linear-interpolated percentile (0 <= p <= 100) on sorted values."""
    if not sorted_values:
        raise ValueError("Cannot compute percentile of empty sequence")
    if len(sorted_values) == 1:
        return float(sorted_values[0])
    rank = (p / 100.0) * (len(sorted_values) - 1)
    low_idx = int(rank)
    high_idx = min(low_idx + 1, len(sorted_values) - 1)
    frac = rank - low_idx
    return float(sorted_values[low_idx] * (1.0 - frac) + sorted_values[high_idx] * frac)


def _reference_fare(leg: LegInput) -> float | None:
    if leg.current_median is not None and leg.current_median > 0:
        return float(leg.current_median)
    if leg.seed_fare_low is not None and leg.seed_fare_high is not None:
        midpoint = (float(leg.seed_fare_low) + float(leg.seed_fare_high)) / 2.0
        return midpoint if midpoint > 0 else None
    return None


def _seed_result(
    leg: LegInput,
    median_wait_min: float | None,
    held_ids: list[str],
) -> FareAggregationResult:
    if leg.seed_fare_low is not None and leg.seed_fare_high is not None:
        low = round(float(leg.seed_fare_low), 2)
        high = round(float(leg.seed_fare_high), 2)
        med = round((low + high) / 2.0, 2)
    else:
        low = None
        high = None
        med = None
    return FareAggregationResult(
        leg_id=leg.id,
        median=med,
        low=low,
        high=high,
        n_reports=0,
        n_distinct_reporters=0,
        confidence="unverified",
        possible_change=False,
        median_wait_min=median_wait_min,
        held_observation_ids=held_ids,
        create_fare_change_report=False,
    )


def _drop_iqr_outliers(obs_list: list[ObservationInput]) -> list[ObservationInput]:
    if len(obs_list) < IQR_MIN_OBS:
        return obs_list
    amounts = sorted(float(o.amount) for o in obs_list)
    q1 = percentile(amounts, 25.0)
    q3 = percentile(amounts, 75.0)
    iqr = q3 - q1
    lower = q1 - IQR_MULTIPLIER * iqr
    upper = q3 + IQR_MULTIPLIER * iqr
    kept = [o for o in obs_list if lower <= float(o.amount) <= upper]
    return kept or obs_list


def _compute_range(obs_list: list[ObservationInput]) -> tuple[float, float]:
    amounts = sorted(float(o.amount) for o in obs_list)
    if len(amounts) >= IQR_MIN_OBS:
        return round(percentile(amounts, 25.0), 2), round(percentile(amounts, 75.0), 2)
    return round(amounts[0], 2), round(amounts[-1], 2)


def _reporter_key(obs: ObservationInput) -> str | None:
    if obs.user_id:
        return f"user:{obs.user_id}"
    if obs.device_id:
        return f"device:{obs.device_id}"
    return None


def _compute_confidence(
    obs_list: list[ObservationInput],
    median_val: float,
    low_val: float,
    high_val: float,
) -> tuple[Confidence, int]:
    non_admin_keys: set[str] = set()
    all_keys: set[str] = set()
    for obs in obs_list:
        key = _reporter_key(obs)
        if not key:
            continue
        if obs.source != "admin":
            non_admin_keys.add(key)
            all_keys.add(key)
        else:
            all_keys.add(key)

    n_distinct = len(all_keys)
    spread_ok = median_val > 0 and ((high_val - low_val) / median_val) <= SPREAD_MAX_RATIO

    if (
        n_distinct >= STRONG_MIN_REPORTERS
        and len(non_admin_keys) >= STRONG_MIN_NON_ADMIN
        and spread_ok
    ):
        return "strong", n_distinct
    if n_distinct >= GOOD_MIN_REPORTERS and spread_ok:
        return "good", n_distinct
    return "early", n_distinct


def _compute_wait_median(observations: list[ObservationInput]) -> float | None:
    waits = [
        float(o.waited_min)
        for o in observations
        if o.status == "accepted" and o.waited_min is not None and o.waited_min >= 0
    ]
    if not waits:
        return None
    return round(float(std_median(waits)), 2)


def aggregate_leg_fare(
    leg: LegInput,
    observations: list[ObservationInput],
    *,
    now: datetime | None = None,
) -> FareAggregationResult:
    """Pure fare aggregation algorithm per section 8.1."""
    ref_now = _ensure_utc(now or datetime.now(UTC))
    accepted_matching = [
        o
        for o in observations
        if o.status == "accepted" and o.fare_basis == leg.fare_basis
    ]
    median_wait = _compute_wait_median(accepted_matching)

    if leg.fare_type in OFFICIAL_FARE_TYPES and leg.official_fare is not None:
        official = round(float(leg.official_fare), 2)
        cutoff_30 = ref_now - timedelta(days=OFFICIAL_CHANGE_DAYS)
        differing = [
            o
            for o in accepted_matching
            if _ensure_utc(o.traveled_at) >= cutoff_30
            and official > 0
            and abs(float(o.amount) - official) / official > OFFICIAL_DIFF_THRESHOLD
        ]
        return FareAggregationResult(
            leg_id=leg.id,
            median=official,
            low=official,
            high=official,
            n_reports=len(accepted_matching),
            n_distinct_reporters=len(
                {k for o in accepted_matching if (k := _reporter_key(o)) is not None}
            ),
            confidence="official",
            possible_change=False,
            median_wait_min=median_wait,
            held_observation_ids=[],
            create_fare_change_report=len(differing) >= OFFICIAL_DIFF_MIN_REPORTS,
        )

    cutoff_180 = ref_now - timedelta(days=WINDOW_DAYS)
    window_obs = [o for o in accepted_matching if _ensure_utc(o.traveled_at) >= cutoff_180]
    if not window_obs:
        return _seed_result(leg, median_wait, [])

    reference = _reference_fare(leg)
    held_ids: list[str] = []
    sane_obs: list[ObservationInput] = []
    for obs in window_obs:
        if reference is not None and (
            float(obs.amount) < SANITY_MIN_RATIO * reference
            or float(obs.amount) > SANITY_MAX_RATIO * reference
        ):
            held_ids.append(obs.id)
        else:
            sane_obs.append(obs)

    if not sane_obs:
        return _seed_result(leg, median_wait, held_ids)

    filtered = _drop_iqr_outliers(sane_obs)
    weighted_pairs = [(float(o.amount), compute_observation_weight(o, ref_now)) for o in filtered]
    overall_median = round(weighted_median(weighted_pairs), 2)
    low_val, high_val = _compute_range(filtered)
    confidence, n_distinct = _compute_confidence(filtered, overall_median, low_val, high_val)

    final_median = overall_median
    final_low = low_val
    final_high = high_val
    possible_change = False

    cutoff_21 = ref_now - timedelta(days=RECENT_CHANGE_DAYS)
    recent_obs = [o for o in sane_obs if _ensure_utc(o.traveled_at) >= cutoff_21]
    if len(recent_obs) >= CHANGE_MIN_REPORTS:
        recent_pairs = [
            (float(o.amount), compute_observation_weight(o, ref_now))
            for o in recent_obs
        ]
        recent_med = round(weighted_median(recent_pairs), 2)
        recent_amounts = [float(o.amount) for o in recent_obs]
        band_ok = (
            recent_med > 0
            and (max(recent_amounts) - min(recent_amounts)) <= CHANGE_MAX_BAND_RATIO * recent_med
        )
        diff_ok = (
            overall_median > 0
            and abs(recent_med - overall_median) / overall_median >= CHANGE_DIFF_RATIO
        )
        if band_ok and diff_ok:
            final_median = recent_med
            final_low, final_high = _compute_range(recent_obs)
            possible_change = True

    return FareAggregationResult(
        leg_id=leg.id,
        median=final_median,
        low=final_low,
        high=final_high,
        n_reports=len(filtered),
        n_distinct_reporters=n_distinct,
        confidence=confidence,
        possible_change=possible_change,
        median_wait_min=median_wait,
        held_observation_ids=held_ids,
        create_fare_change_report=False,
    )


def _row_to_leg_input(row: dict[str, Any]) -> LegInput:
    return LegInput(
        id=str(row["id"]),
        fare_basis=str(row["fare_basis"]),
        fare_type=str(row["fare_type"]),
        official_fare=float(row["official_fare"]) if row.get("official_fare") is not None else None,
        seed_fare_low=float(row["seed_fare_low"]) if row.get("seed_fare_low") is not None else None,
        seed_fare_high=(
            float(row["seed_fare_high"]) if row.get("seed_fare_high") is not None else None
        ),
        current_median=(
            float(row["current_median"]) if row.get("current_median") is not None else None
        ),
    )


def _row_to_observation_input(row: dict[str, Any]) -> ObservationInput:
    context = row.get("context") or {}
    waited_raw = context.get("waited_min") if isinstance(context, dict) else None
    waited_min = float(waited_raw) if waited_raw is not None else None
    return ObservationInput(
        id=str(row["id"]),
        leg_id=str(row["leg_id"]),
        amount=float(row["amount"]),
        fare_basis=str(row["fare_basis"]),
        traveled_at=row["traveled_at"],
        source=str(row["source"]),
        device_id=row.get("device_id"),
        status=str(row["status"]),
        waited_min=waited_min,
        user_id=str(row["user_id"]) if row.get("user_id") is not None else None,
        weight=float(row["weight"]) if row.get("weight") is not None else None,
    )


def recompute_leg(conn: Connection, leg_id: str, *, now: datetime | None = None) -> dict[str, int]:
    """Recompute leg_fares for a single leg."""
    return recompute_all(conn, leg_ids=[leg_id], now=now)


def compute_user_trust_score(
    observations: list[ObservationInput],
    leg_medians: dict[str, float],
    mod_accepted_ids: set[str],
) -> float:
    """Compute user trust_score from accepted/rejected observations per section 6A."""
    score = TRUST_BASE
    for obs in observations:
        if obs.status == "accepted":
            med = leg_medians.get(obs.leg_id)
            accurate = (
                med is not None
                and med > 0
                and abs(float(obs.amount) - med) / med <= TRUST_ACCURACY_BAND
            )
            if accurate or obs.id in mod_accepted_ids:
                score += TRUST_GOOD_STEP
        elif obs.status == "rejected":
            score -= TRUST_REJECT_PENALTY
    return round(min(TRUST_MAX, max(TRUST_MIN, score)), 2)


def _recompute_user_trust_scores(
    conn: Connection,
    leg_medians: dict[str, float],
) -> int:
    user_obs_rows = conn.execute(
        """
        SELECT
            id::text AS id,
            leg_id::text AS leg_id,
            amount,
            fare_basis,
            traveled_at,
            source,
            device_id,
            status,
            context,
            weight,
            user_id::text AS user_id
        FROM fare_observations
        WHERE user_id IS NOT NULL
        """
    ).fetchall()
    if not user_obs_rows:
        return 0

    mod_rows = conn.execute(
        """
        SELECT target_id::text AS target_id
        FROM audit_log
        WHERE action = 'fare_accepted' AND target_id IS NOT NULL
        """
    ).fetchall()
    mod_accepted_ids = {str(r["target_id"]) for r in mod_rows}

    by_user: dict[str, list[ObservationInput]] = {}
    for row in user_obs_rows:
        obs = _row_to_observation_input(row)
        if obs.user_id:
            by_user.setdefault(obs.user_id, []).append(obs)

    for uid, obs_list in by_user.items():
        new_score = compute_user_trust_score(obs_list, leg_medians, mod_accepted_ids)
        conn.execute(
            "UPDATE users SET trust_score = %s WHERE id = %s::uuid",
            (new_score, uid),
        )
    return len(by_user)


def _cleanup_expired_auth_tokens(conn: Connection) -> None:
    conn.execute("DELETE FROM email_otps WHERE expires_at < now()")
    conn.execute("DELETE FROM refresh_tokens WHERE expires_at < now()")


def recompute_all(
    conn: Connection,
    *,
    leg_ids: list[str] | None = None,
    now: datetime | None = None,
) -> dict[str, int]:
    """Read legs and fare_observations, apply 8.1 rules, and upsert leg_fares."""
    ref_now = _ensure_utc(now or datetime.now(UTC))

    if leg_ids is not None:
        leg_rows = conn.execute(
            """
            SELECT
                l.id::text AS id,
                l.fare_basis,
                l.fare_type,
                l.official_fare,
                l.seed_fare_low,
                l.seed_fare_high,
                lf.median AS current_median
            FROM legs l
            LEFT JOIN leg_fares lf ON lf.leg_id = l.id
            WHERE l.id = ANY(%s::uuid[])
            """,
            (leg_ids,),
        ).fetchall()
        obs_rows = conn.execute(
            """
            SELECT
                id::text AS id,
                leg_id::text AS leg_id,
                amount,
                fare_basis,
                traveled_at,
                source,
                device_id,
                status,
                context,
                weight,
                user_id::text AS user_id
            FROM fare_observations
            WHERE leg_id = ANY(%s::uuid[])
              AND status = 'accepted'
            """,
            (leg_ids,),
        ).fetchall()
    else:
        leg_rows = conn.execute(
            """
            SELECT
                l.id::text AS id,
                l.fare_basis,
                l.fare_type,
                l.official_fare,
                l.seed_fare_low,
                l.seed_fare_high,
                lf.median AS current_median
            FROM legs l
            LEFT JOIN leg_fares lf ON lf.leg_id = l.id
            """
        ).fetchall()
        obs_rows = conn.execute(
            """
            SELECT
                id::text AS id,
                leg_id::text AS leg_id,
                amount,
                fare_basis,
                traveled_at,
                source,
                device_id,
                status,
                context,
                weight,
                user_id::text AS user_id
            FROM fare_observations
            WHERE status = 'accepted'
            """
        ).fetchall()

    obs_by_leg: dict[str, list[ObservationInput]] = {}
    for row in obs_rows:
        obs = _row_to_observation_input(row)
        obs_by_leg.setdefault(obs.leg_id, []).append(obs)

    recomputed = 0
    held_total = 0
    reports_created = 0
    leg_medians: dict[str, float] = {}

    with conn.transaction():
        for leg_row in leg_rows:
            leg = _row_to_leg_input(leg_row)
            result = aggregate_leg_fare(leg, obs_by_leg.get(leg.id, []), now=ref_now)
            if result.median is not None:
                leg_medians[leg.id] = float(result.median)

            if result.held_observation_ids:
                conn.execute(
                    """
                    UPDATE fare_observations
                    SET status = 'held'
                    WHERE id = ANY(%s::uuid[])
                    """,
                    (result.held_observation_ids,),
                )
                held_total += len(result.held_observation_ids)

            if result.create_fare_change_report:
                existing = conn.execute(
                    """
                    SELECT 1 FROM reports
                    WHERE kind = 'fare_change'
                      AND target_type = 'leg'
                      AND target_id = %s::uuid
                      AND status = 'open'
                    LIMIT 1
                    """,
                    (leg.id,),
                ).fetchone()
                if existing is None:
                    conn.execute(
                        """
                        INSERT INTO reports (kind, target_type, target_id, note, status)
                        VALUES (
                            'fare_change',
                            'leg',
                            %s::uuid,
                            'Recent observations differ from official fare by >15%',
                            'open'
                        )
                        """,
                        (leg.id,),
                    )
                    reports_created += 1

            conn.execute(
                """
                INSERT INTO leg_fares (
                    leg_id, median, low, high, n_reports, n_distinct_reporters,
                    confidence, possible_change, median_wait_min, computed_at
                ) VALUES (
                    %s::uuid, %s, %s, %s, %s, %s, %s, %s, %s, %s
                )
                ON CONFLICT (leg_id) DO UPDATE
                SET median = EXCLUDED.median,
                    low = EXCLUDED.low,
                    high = EXCLUDED.high,
                    n_reports = EXCLUDED.n_reports,
                    n_distinct_reporters = EXCLUDED.n_distinct_reporters,
                    confidence = EXCLUDED.confidence,
                    possible_change = EXCLUDED.possible_change,
                    median_wait_min = EXCLUDED.median_wait_min,
                    computed_at = EXCLUDED.computed_at
                """,
                (
                    result.leg_id,
                    result.median,
                    result.low,
                    result.high,
                    result.n_reports,
                    result.n_distinct_reporters,
                    result.confidence,
                    result.possible_change,
                    result.median_wait_min,
                    ref_now,
                ),
            )
            recomputed += 1

        if leg_ids is None:
            _recompute_user_trust_scores(conn, leg_medians)
            _cleanup_expired_auth_tokens(conn)

    return {
        "recomputed_legs": recomputed,
        "held_observations": held_total,
        "fare_change_reports": reports_created,
    }
