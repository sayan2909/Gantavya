from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from psycopg import Connection

from app.db.pool import db_session
from app.schemas.common import Lang
from app.schemas.reads import PlaceAutocompleteResponse
from app.services.geocoding import autocomplete_places

router = APIRouter(tags=["places"])


@router.get("/places/autocomplete", response_model=PlaceAutocompleteResponse)
def get_places_autocomplete(
    request: Request,
    conn: Annotated[Connection, Depends(db_session)],
    q: Annotated[str, Query(max_length=120)] = "",
    lang: Annotated[Lang, Query()] = "en",
) -> PlaceAutocompleteResponse:
    photon_url = getattr(request.app.state.settings, "photon_url", "")
    results = autocomplete_places(conn, query=q, lang=lang, photon_url=photon_url)
    return PlaceAutocompleteResponse(results=results)
