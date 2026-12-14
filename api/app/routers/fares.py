import json
from datetime import UTC, datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Request
from psycopg import Connection

from app.core.ratelimit import check_write_limits
from app.core.security import get_current_user, require_device_id, verify_turnstile_if_configured
from app.db.pool import db_session
from app.schemas.contributions import FareReportRequest, OkResponse
from app.services.fares import SANITY_MAX_RATIO, SANITY_MIN_RATIO, WEIGHT_ANON_COMMUNITY

router = APIRouter(tags=["fares"])


def _compute_reference(leg: dict[str, object]) -> float | None:
    if leg.get("current_median") is not None and float(leg["current_median"]) > 0:
        return float(leg["current_median"])
    if leg.get("official_fare") is not None and float(leg["official_fare"]) > 0:
        return float(leg["official_fare"])
    low = leg.get("seed_fare_low")
    high = leg.get("seed_fare_high")
    if low is not None and high is not None:
        mid = (float(low) + float(high)) / 2.0
        return mid if mid > 0 else None
    return None


def compute_signed_in_weight(trust_score: float) -> float:
    return min(1.2, max(0.3, 0.6 * trust_score))


@router.post("/fares", response_model=OkResponse)
def post_fare_report(
    body: FareReportRequest,
    request: Request,
    device_id: Annotated[str, Depends(require_device_id)],
    conn: Annotated[Connection, Depends(db_session)],
    user: Annotated[dict[str, Any] | None, Depends(get_current_user)] = None,
) -> OkResponse:
    if body.hp.strip():
        return OkResponse(ok=True)

    if user is not None and user.get("banned"):
        raise HTTPException(
            status_code=403,
            detail={"code": "forbidden", "message": "Account is suspended"},
        )

    verify_turnstile_if_configured(request, body.turnstile_token)
    user_id = str(user["id"]) if user is not None else None
    check_write_limits(request, device_id, user_id=user_id)

    leg = conn.execute(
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
        WHERE l.id = %s AND l.status = 'verified'
        """,
        (body.leg_id,),
    ).fetchone()
    if leg is None:
        raise HTTPException(
            status_code=404,
            detail={"code": "not_found", "message": "Leg not found"},
        )

    existing_today = conn.execute(
        """
        SELECT 1 FROM fare_observations
        WHERE leg_id = %s
          AND device_id = %s
          AND created_at >= (now() AT TIME ZONE 'Asia/Kolkata')::date AT TIME ZONE 'Asia/Kolkata'
        LIMIT 1
        """,
        (body.leg_id, device_id),
    ).fetchone()
    if existing_today is not None:
        return OkResponse(ok=True)

    reference = _compute_reference(leg)
    status = "accepted"
    if reference is not None and (
        body.amount < SANITY_MIN_RATIO * reference or body.amount > SANITY_MAX_RATIO * reference
    ):
        status = "held"

    traveled_at = body.traveled_at or datetime.now(UTC)
    context_dict = body.context.model_dump(exclude_none=True) if body.context else {}
    weight = (
        compute_signed_in_weight(float(user.get("trust_score") or 1.0))
        if user is not None
        else WEIGHT_ANON_COMMUNITY
    )

    with conn.transaction():
        conn.execute(
            """
            INSERT INTO fare_observations (
                leg_id, amount, fare_basis, vehicle_type, time_band,
                traveled_at, source, device_id, weight, status, context, user_id
            ) VALUES (
                %s, %s, %s, %s, %s, %s, 'community', %s, %s, %s, %s::jsonb, %s::uuid
            )
            """,
            (
                body.leg_id,
                body.amount,
                body.fare_basis,
                body.vehicle_type,
                body.time_band,
                traveled_at,
                device_id,
                weight,
                status,
                json.dumps(context_dict),
                user_id,
            ),
        )

    return OkResponse(ok=True)
