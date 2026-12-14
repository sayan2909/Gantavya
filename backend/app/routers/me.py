import json
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from psycopg import Connection

from app.core.security import require_user
from app.db.pool import db_session
from app.routers._mappers import format_iso
from app.schemas.auth import (
    MePatchRequest,
    SavedTripItem,
    SavedTripsResponse,
    SaveTripRequest,
    UserProfile,
)
from app.schemas.contributions import OkResponse

router = APIRouter(prefix="/me", tags=["me"])


def _to_profile(user: dict[str, Any]) -> UserProfile:
    return UserProfile(
        id=str(user["id"]),
        email=str(user["email"]),
        display_name=user.get("display_name"),
        language=user.get("language") or "en",
        role=user.get("role") or "user",
        trust_score=float(user.get("trust_score") or 1.0),
        banned=bool(user.get("banned") or False),
        consent_at=format_iso(user.get("consent_at")),
    )


@router.get("", response_model=UserProfile)
def get_me(user: Annotated[dict[str, Any], Depends(require_user)]) -> UserProfile:
    return _to_profile(user)


@router.patch("", response_model=UserProfile)
def patch_me(
    body: MePatchRequest,
    user: Annotated[dict[str, Any], Depends(require_user)],
    conn: Annotated[Connection, Depends(db_session)],
) -> UserProfile:
    updates = body.model_dump(exclude_unset=True)
    if not updates:
        return _to_profile(user)

    new_display = updates.get("display_name", user.get("display_name"))
    new_lang = updates.get("language", user.get("language") or "en")

    with conn.transaction():
        updated = conn.execute(
            """
            UPDATE users
            SET display_name = %s,
                language = %s
            WHERE id = %s::uuid
            RETURNING id::text AS id, google_sub, email, display_name, language,
                      role, trust_score, banned, consent_at
            """,
            (new_display, new_lang, user["id"]),
        ).fetchone()
    assert updated is not None
    return _to_profile(updated)


@router.delete("", response_model=OkResponse)
def delete_me(
    user: Annotated[dict[str, Any], Depends(require_user)],
    conn: Annotated[Connection, Depends(db_session)],
) -> OkResponse:
    uid = user["id"]
    with conn.transaction():
        conn.execute("UPDATE stops SET created_by = NULL WHERE created_by = %s::uuid", (uid,))
        conn.execute("UPDATE legs SET created_by = NULL WHERE created_by = %s::uuid", (uid,))
        conn.execute(
            "UPDATE fare_observations SET user_id = NULL WHERE user_id = %s::uuid",
            (uid,),
        )
        conn.execute("UPDATE trip_feedback SET user_id = NULL WHERE user_id = %s::uuid", (uid,))
        conn.execute("UPDATE reports SET user_id = NULL WHERE user_id = %s::uuid", (uid,))
        conn.execute("UPDATE audit_log SET user_id = NULL WHERE user_id = %s::uuid", (uid,))
        conn.execute("DELETE FROM saved_trips WHERE user_id = %s::uuid", (uid,))
        conn.execute("DELETE FROM users WHERE id = %s::uuid", (uid,))
    return OkResponse(ok=True)


@router.get("/trips", response_model=SavedTripsResponse)
def get_my_trips(
    user: Annotated[dict[str, Any], Depends(require_user)],
    conn: Annotated[Connection, Depends(db_session)],
) -> SavedTripsResponse:
    rows = conn.execute(
        """
        SELECT id::text AS id, journey, snapshot_hash, created_at
        FROM saved_trips
        WHERE user_id = %s::uuid
        ORDER BY created_at DESC
        """,
        (user["id"],),
    ).fetchall()
    return SavedTripsResponse(
        trips=[
            SavedTripItem(
                id=str(r["id"]),
                journey=dict(r["journey"]),
                snapshot_hash=str(r["snapshot_hash"]),
                created_at=format_iso(r["created_at"]) or "",
            )
            for r in rows
        ]
    )


@router.post("/trips", response_model=SavedTripItem)
def post_my_trip(
    body: SaveTripRequest,
    user: Annotated[dict[str, Any], Depends(require_user)],
    conn: Annotated[Connection, Depends(db_session)],
) -> SavedTripItem:
    with conn.transaction():
        row = conn.execute(
            """
            INSERT INTO saved_trips (user_id, journey, snapshot_hash)
            VALUES (%s::uuid, %s::jsonb, %s)
            ON CONFLICT (user_id, snapshot_hash) DO UPDATE
            SET journey = EXCLUDED.journey
            RETURNING id::text AS id, journey, snapshot_hash, created_at
            """,
            (user["id"], json.dumps(body.journey), body.snapshot_hash),
        ).fetchone()
    assert row is not None
    return SavedTripItem(
        id=str(row["id"]),
        journey=dict(row["journey"]),
        snapshot_hash=str(row["snapshot_hash"]),
        created_at=format_iso(row["created_at"]) or "",
    )


@router.delete("/trips/{trip_id}", response_model=OkResponse)
def delete_my_trip(
    trip_id: UUID,
    user: Annotated[dict[str, Any], Depends(require_user)],
    conn: Annotated[Connection, Depends(db_session)],
) -> OkResponse:
    with conn.transaction():
        deleted = conn.execute(
            """
            DELETE FROM saved_trips
            WHERE id = %s AND user_id = %s::uuid
            RETURNING id::text AS id
            """,
            (trip_id, user["id"]),
        ).fetchone()
    if deleted is None:
        raise HTTPException(
            status_code=404,
            detail={"code": "not_found", "message": "Saved trip not found"},
        )
    return OkResponse(ok=True, id=str(deleted["id"]))
