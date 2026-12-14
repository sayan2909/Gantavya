import json
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import PlainTextResponse
from psycopg import Connection

from app.core.security import Actor, require_moderator_or_admin
from app.db.pool import db_session
from app.routers._mappers import format_iso
from app.routers.journeys import rebuild_cached_graph
from app.schemas.admin import (
    AdminActionResponse,
    AdminImportResponse,
    AdminQueueResponse,
    HeldFareItem,
    ImportRowErrorOut,
    LegPatchRequest,
    OpenReportItem,
    ResolveReportRequest,
    StopPatchRequest,
)
from app.services.fares import recompute_leg
from app.services.imports import ImportKind, build_search_text, import_csv_text

router = APIRouter(prefix="/admin", tags=["admin"])

CSV_TEMPLATES: dict[ImportKind, str] = {
    "stops": (
        "name,name_bn,aliases,type,lat,lng,landmark_hint,landmark_hint_bn,"
        "photo_urls,parent_name,zone,region_code,last_verified_at\n"
    ),
    "legs": (
        "from_name,to_name,mode,operator,vehicle_type,fare_basis,fare_type,"
        "official_fare,seed_fare_low,seed_fare_high,typical_minutes,distance_km,"
        "reliability,directions_en,directions_bn,schedule_type,interval_min,"
        "first,last,reverse,notes,last_verified_at\n"
    ),
    "fares": (
        "from_name,to_name,mode,amount,fare_basis,time_band,"
        "traveled_at,vehicle_type,waited_min\n"
    ),
    "route_pages": "slug,from_name,to_name,title,title_bn,intro,intro_bn\n",
}

_STOP_UPDATE_COLUMNS = {
    "name": "name = %s",
    "name_bn": "name_bn = %s",
    "aliases": "aliases = %s",
    "search_text": "search_text = %s",
    "type": "type = %s",
    "landmark_hint": "landmark_hint = %s",
    "landmark_hint_bn": "landmark_hint_bn = %s",
    "photo_urls": "photo_urls = %s",
    "status": "status = %s",
}

_LEG_UPDATE_COLUMNS = {
    "operator": "operator = %s",
    "vehicle_type": "vehicle_type = %s",
    "fare_basis": "fare_basis = %s",
    "fare_type": "fare_type = %s",
    "official_fare": "official_fare = %s",
    "seed_fare_low": "seed_fare_low = %s",
    "seed_fare_high": "seed_fare_high = %s",
    "typical_minutes": "typical_minutes = %s",
    "distance_km": "distance_km = %s",
    "reliability": "reliability = %s",
    "notes": "notes = %s",
    "status": "status = %s",
}


def write_audit_log(
    conn: Connection,
    *,
    actor: Actor,
    action: str,
    target_type: str,
    target_id: UUID | None,
    before: dict[str, Any] | None,
    after: dict[str, Any] | None,
) -> None:
    conn.execute(
        """
        INSERT INTO audit_log (actor, action, target_type, target_id, before, after, user_id)
        VALUES (%s, %s, %s, %s, %s::jsonb, %s::jsonb, %s::uuid)
        """,
        (
            actor.label,
            action,
            target_type,
            target_id,
            json.dumps(before, default=str) if before is not None else None,
            json.dumps(after, default=str) if after is not None else None,
            actor.user_id,
        ),
    )


@router.get("/queue", response_model=AdminQueueResponse)
def get_admin_queue(
    _actor: Annotated[Actor, Depends(require_moderator_or_admin)],
    conn: Annotated[Connection, Depends(db_session)],
) -> AdminQueueResponse:
    held_rows = conn.execute(
        """
        SELECT
            fo.id::text AS id,
            fo.leg_id::text AS leg_id,
            fs.name AS from_name,
            ts.name AS to_name,
            l.mode,
            fo.amount,
            fo.fare_basis,
            fo.time_band,
            fo.traveled_at,
            fo.device_id,
            fo.created_at
        FROM fare_observations fo
        JOIN legs l ON l.id = fo.leg_id
        JOIN stops fs ON fs.id = l.from_stop
        JOIN stops ts ON ts.id = l.to_stop
        WHERE fo.status = 'held'
        ORDER BY fo.created_at ASC
        """
    ).fetchall()

    report_rows = conn.execute(
        """
        SELECT
            id::text AS id,
            kind,
            target_type,
            target_id::text AS target_id,
            note,
            device_id,
            status,
            created_at
        FROM reports
        WHERE status = 'open'
        ORDER BY created_at ASC
        """
    ).fetchall()

    return AdminQueueResponse(
        held_fares=[
            HeldFareItem(
                id=str(r["id"]),
                leg_id=str(r["leg_id"]),
                from_name=r.get("from_name"),
                to_name=r.get("to_name"),
                mode=r.get("mode"),
                amount=float(r["amount"]),
                fare_basis=r["fare_basis"],
                time_band=r.get("time_band"),
                traveled_at=format_iso(r["traveled_at"]) or "",
                device_id=r.get("device_id"),
                created_at=format_iso(r["created_at"]) or "",
            )
            for r in held_rows
        ],
        open_reports=[
            OpenReportItem(
                id=str(r["id"]),
                kind=str(r["kind"]),
                target_type=r.get("target_type"),
                target_id=str(r["target_id"]) if r.get("target_id") else None,
                note=r.get("note"),
                device_id=r.get("device_id"),
                status=str(r["status"]),
                created_at=format_iso(r["created_at"]) or "",
            )
            for r in report_rows
        ],
    )


def _moderate_fare(
    conn: Connection,
    *,
    fare_id: UUID,
    new_status: str,
    actor: Actor,
) -> tuple[str, dict[str, Any]]:
    before = conn.execute(
        """
        SELECT id::text AS id, leg_id::text AS leg_id, amount, status
        FROM fare_observations
        WHERE id = %s
        """,
        (fare_id,),
    ).fetchone()
    if before is None:
        raise HTTPException(
            status_code=404,
            detail={"code": "not_found", "message": "Fare observation not found"},
        )

    after = {**before, "status": new_status}
    with conn.transaction():
        conn.execute(
            "UPDATE fare_observations SET status = %s WHERE id = %s",
            (new_status, fare_id),
        )
        write_audit_log(
            conn,
            actor=actor,
            action=f"fare_{new_status}",
            target_type="fare_observation",
            target_id=fare_id,
            before=before,
            after=after,
        )
    return str(before["leg_id"]), after


@router.post("/fares/{fare_id}/accept", response_model=AdminActionResponse)
def post_accept_fare(
    fare_id: UUID,
    request: Request,
    actor: Annotated[Actor, Depends(require_moderator_or_admin)],
    conn: Annotated[Connection, Depends(db_session)],
) -> AdminActionResponse:
    leg_id, _ = _moderate_fare(conn, fare_id=fare_id, new_status="accepted", actor=actor)
    summary = recompute_leg(conn, leg_id)
    rebuild_cached_graph(request.app, conn)
    return AdminActionResponse(ok=True, id=str(fare_id), status="accepted", extra=summary)


@router.post("/fares/{fare_id}/reject", response_model=AdminActionResponse)
def post_reject_fare(
    fare_id: UUID,
    actor: Annotated[Actor, Depends(require_moderator_or_admin)],
    conn: Annotated[Connection, Depends(db_session)],
) -> AdminActionResponse:
    _moderate_fare(conn, fare_id=fare_id, new_status="rejected", actor=actor)
    return AdminActionResponse(ok=True, id=str(fare_id), status="rejected")


@router.post("/reports/{report_id}/resolve", response_model=AdminActionResponse)
def post_resolve_report(
    report_id: UUID,
    actor: Annotated[Actor, Depends(require_moderator_or_admin)],
    conn: Annotated[Connection, Depends(db_session)],
    body: ResolveReportRequest | None = None,
) -> AdminActionResponse:
    new_status = body.status if body is not None else "resolved"
    before = conn.execute(
        "SELECT id::text AS id, kind, status FROM reports WHERE id = %s",
        (report_id,),
    ).fetchone()
    if before is None:
        raise HTTPException(
            status_code=404,
            detail={"code": "not_found", "message": "Report not found"},
        )
    after = {**before, "status": new_status}
    with conn.transaction():
        conn.execute("UPDATE reports SET status = %s WHERE id = %s", (new_status, report_id))
        write_audit_log(
            conn,
            actor=actor,
            action="report_resolve",
            target_type="report",
            target_id=report_id,
            before=before,
            after=after,
        )
    return AdminActionResponse(ok=True, id=str(report_id), status=new_status)


@router.patch("/stops/{stop_id}", response_model=AdminActionResponse)
def patch_admin_stop(
    stop_id: UUID,
    body: StopPatchRequest,
    request: Request,
    actor: Annotated[Actor, Depends(require_moderator_or_admin)],
    conn: Annotated[Connection, Depends(db_session)],
) -> AdminActionResponse:
    before = conn.execute(
        """
        SELECT id::text AS id, name, name_bn, aliases, type,
               landmark_hint, landmark_hint_bn, photo_urls, status
        FROM stops
        WHERE id = %s
        """,
        (stop_id,),
    ).fetchone()
    if before is None:
        raise HTTPException(
            status_code=404,
            detail={"code": "not_found", "message": "Stop not found"},
        )

    updates = body.model_dump(exclude_unset=True)
    if updates:
        merged_name = str(updates.get("name", before["name"]))
        merged_name_bn = updates.get("name_bn", before["name_bn"])
        merged_aliases = list(updates.get("aliases", before["aliases"]) or [])
        if any(k in updates for k in ("name", "name_bn", "aliases")):
            updates["search_text"] = build_search_text(merged_name, merged_name_bn, merged_aliases)

        assignments = [_STOP_UPDATE_COLUMNS[k] for k in updates if k in _STOP_UPDATE_COLUMNS]
        values = [updates[k] for k in updates if k in _STOP_UPDATE_COLUMNS]
        if assignments:
            after = {**before, **updates}
            with conn.transaction():
                conn.execute(
                    f"UPDATE stops SET {', '.join(assignments)} WHERE id = %s",
                    (*values, stop_id),
                )
                write_audit_log(
                    conn,
                    actor=actor,
                    action="stop_patch",
                    target_type="stop",
                    target_id=stop_id,
                    before=before,
                    after=after,
                )
            rebuild_cached_graph(request.app, conn)

    return AdminActionResponse(ok=True, id=str(stop_id))


@router.patch("/legs/{leg_id}", response_model=AdminActionResponse)
def patch_admin_leg(
    leg_id: UUID,
    body: LegPatchRequest,
    request: Request,
    actor: Annotated[Actor, Depends(require_moderator_or_admin)],
    conn: Annotated[Connection, Depends(db_session)],
) -> AdminActionResponse:
    before = conn.execute(
        """
        SELECT id::text AS id, operator, vehicle_type, fare_basis, fare_type,
               official_fare, seed_fare_low, seed_fare_high, typical_minutes,
               distance_km, reliability, notes, status
        FROM legs
        WHERE id = %s
        """,
        (leg_id,),
    ).fetchone()
    if before is None:
        raise HTTPException(
            status_code=404,
            detail={"code": "not_found", "message": "Leg not found"},
        )

    updates = body.model_dump(exclude_unset=True)
    if updates:
        assignments = [_LEG_UPDATE_COLUMNS[k] for k in updates if k in _LEG_UPDATE_COLUMNS]
        values = [updates[k] for k in updates if k in _LEG_UPDATE_COLUMNS]
        if assignments:
            assignments.append("updated_at = now()")
            after = {**before, **updates}
            with conn.transaction():
                conn.execute(
                    f"UPDATE legs SET {', '.join(assignments)} WHERE id = %s",
                    (*values, leg_id),
                )
                write_audit_log(
                    conn,
                    actor=actor,
                    action="leg_patch",
                    target_type="leg",
                    target_id=leg_id,
                    before=before,
                    after=after,
                )
            rebuild_cached_graph(request.app, conn)

    return AdminActionResponse(ok=True, id=str(leg_id))


@router.post("/import", response_model=AdminImportResponse)
async def post_admin_import(
    kind: Annotated[ImportKind, Query()],
    file: Annotated[UploadFile, File(...)],
    request: Request,
    actor: Annotated[Actor, Depends(require_moderator_or_admin)],
    conn: Annotated[Connection, Depends(db_session)],
) -> AdminImportResponse:
    raw_bytes = await file.read()
    csv_text = raw_bytes.decode("utf-8-sig")
    report = import_csv_text(conn, kind, csv_text)
    with conn.transaction():
        write_audit_log(
            conn,
            actor=actor,
            action="admin_import",
            target_type=kind,
            target_id=None,
            before=None,
            after={
                "kind": kind,
                "total_rows": report.total_rows,
                "imported": report.imported,
                "skipped_duplicates": report.skipped_duplicates,
                "errors": len(report.errors),
            },
        )
    if kind in {"stops", "legs"}:
        rebuild_cached_graph(request.app, conn)

    return AdminImportResponse(
        kind=report.kind,
        total_rows=report.total_rows,
        imported=report.imported,
        skipped_duplicates=report.skipped_duplicates,
        errors=[
            ImportRowErrorOut(row_number=err.row_number, message=err.message)
            for err in report.errors
        ],
    )


@router.get("/import/template/{kind}", response_class=PlainTextResponse)
def get_import_template(
    kind: ImportKind,
    _actor: Annotated[Actor, Depends(require_moderator_or_admin)],
) -> PlainTextResponse:
    return PlainTextResponse(
        content=CSV_TEMPLATES[kind],
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{kind}.csv"'},
    )


def _moderate_entity(
    conn: Connection,
    *,
    table: str,
    entity_id: UUID,
    new_status: str,
    actor: Actor,
    request: Request | None = None,
) -> AdminActionResponse:
    before = conn.execute(
        f"SELECT id::text AS id, status FROM {table} WHERE id = %s",
        (entity_id,),
    ).fetchone()
    if before is None:
        raise HTTPException(
            status_code=404,
            detail={"code": "not_found", "message": f"{table[:-1].title()} not found"},
        )
    after = {**before, "status": new_status}
    with conn.transaction():
        conn.execute(f"UPDATE {table} SET status = %s WHERE id = %s", (new_status, entity_id))
        write_audit_log(
            conn,
            actor=actor,
            action=f"{table[:-1]}_{new_status}",
            target_type=table[:-1],
            target_id=entity_id,
            before=before,
            after=after,
        )
    if new_status == "verified" and request is not None:
        rebuild_cached_graph(request.app, conn)
    return AdminActionResponse(ok=True, id=str(entity_id), status=new_status)


@router.post("/stops/{stop_id}/verify", response_model=AdminActionResponse)
def post_verify_stop(
    stop_id: UUID,
    request: Request,
    actor: Annotated[Actor, Depends(require_moderator_or_admin)],
    conn: Annotated[Connection, Depends(db_session)],
) -> AdminActionResponse:
    return _moderate_entity(
        conn,
        table="stops",
        entity_id=stop_id,
        new_status="verified",
        actor=actor,
        request=request,
    )


@router.post("/stops/{stop_id}/reject", response_model=AdminActionResponse)
def post_reject_stop(
    stop_id: UUID,
    actor: Annotated[Actor, Depends(require_moderator_or_admin)],
    conn: Annotated[Connection, Depends(db_session)],
) -> AdminActionResponse:
    return _moderate_entity(
        conn,
        table="stops",
        entity_id=stop_id,
        new_status="rejected",
        actor=actor,
    )


@router.post("/legs/{leg_id}/verify", response_model=AdminActionResponse)
def post_verify_leg(
    leg_id: UUID,
    request: Request,
    actor: Annotated[Actor, Depends(require_moderator_or_admin)],
    conn: Annotated[Connection, Depends(db_session)],
) -> AdminActionResponse:
    return _moderate_entity(
        conn,
        table="legs",
        entity_id=leg_id,
        new_status="verified",
        actor=actor,
        request=request,
    )


@router.post("/legs/{leg_id}/reject", response_model=AdminActionResponse)
def post_reject_leg(
    leg_id: UUID,
    actor: Annotated[Actor, Depends(require_moderator_or_admin)],
    conn: Annotated[Connection, Depends(db_session)],
) -> AdminActionResponse:
    return _moderate_entity(
        conn,
        table="legs",
        entity_id=leg_id,
        new_status="rejected",
        actor=actor,
    )


@router.post("/users/{user_id}/ban", response_model=AdminActionResponse)
def post_ban_user(
    user_id: UUID,
    actor: Annotated[Actor, Depends(require_moderator_or_admin)],
    conn: Annotated[Connection, Depends(db_session)],
) -> AdminActionResponse:
    before = conn.execute(
        "SELECT id::text AS id, email, banned FROM users WHERE id = %s",
        (user_id,),
    ).fetchone()
    if before is None:
        raise HTTPException(
            status_code=404,
            detail={"code": "not_found", "message": "User not found"},
        )
    after = {**before, "banned": True}
    with conn.transaction():
        conn.execute("UPDATE users SET banned = true WHERE id = %s", (user_id,))
        write_audit_log(
            conn,
            actor=actor,
            action="user_ban",
            target_type="user",
            target_id=user_id,
            before=before,
            after=after,
        )
    return AdminActionResponse(ok=True, id=str(user_id), status="banned")
