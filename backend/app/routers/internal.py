import hmac
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from psycopg import Connection
from pydantic import BaseModel

from app.db.pool import db_session
from app.routers.journeys import rebuild_cached_graph
from app.services.fares import recompute_all

router = APIRouter(tags=["internal"])


class RecomputeResponse(BaseModel):
    ok: bool = True
    recomputed_legs: int
    held_observations: int
    fare_change_reports: int


@router.post("/internal/recompute", response_model=RecomputeResponse)
def post_internal_recompute(
    request: Request,
    conn: Annotated[Connection, Depends(db_session)],
    x_internal_token: Annotated[str | None, Header(alias="X-Internal-Token")] = None,
) -> RecomputeResponse:
    expected = getattr(request.app.state.settings, "internal_job_token", "")
    if (
        not expected
        or not x_internal_token
        or not hmac.compare_digest(x_internal_token, expected)
    ):
        raise HTTPException(
            status_code=401,
            detail={"code": "unauthorized", "message": "Invalid internal token"},
        )

    summary = recompute_all(conn)
    rebuild_cached_graph(request.app, conn)
    return RecomputeResponse(ok=True, **summary)
