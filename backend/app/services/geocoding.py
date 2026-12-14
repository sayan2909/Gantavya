from typing import Any

import httpx
from cachetools import TTLCache
from psycopg import Connection

from app.db.queries import reads as read_queries
from app.schemas.common import Lang
from app.schemas.reads import PlaceAutocompleteItem

KOLKATA_LAT = 22.5726
KOLKATA_LNG = 88.3639
PHOTON_TTL_SECONDS = 24 * 60 * 60
MIN_QUERY_LEN = 2
PHOTON_MIN_QUERY_LEN = 3
OWN_STOPS_LIMIT = 6
PHOTON_LIMIT = 5

_photon_cache: TTLCache[tuple[str, str], list[PlaceAutocompleteItem]] = TTLCache(
    maxsize=1024,
    ttl=PHOTON_TTL_SECONDS,
)


def clear_photon_cache() -> None:
    """Clear the in-memory Photon geocoding cache (useful in tests)."""
    _photon_cache.clear()


def _localize_stop_item(row: dict[str, Any], lang: Lang) -> PlaceAutocompleteItem:
    landmark = row.get("landmark_hint_bn") or row.get("landmark_hint")
    if lang == "en":
        landmark = row.get("landmark_hint")
    return PlaceAutocompleteItem(
        kind="stop",
        id=str(row["id"]),
        name=str(row["name"]),
        name_bn=row.get("name_bn"),
        lat=float(row["lat"]),
        lng=float(row["lng"]),
        type=row.get("type"),
        landmark_hint=landmark,
    )


def _parse_photon_features(features: list[dict[str, Any]]) -> list[PlaceAutocompleteItem]:
    items: list[PlaceAutocompleteItem] = []
    for feature in features:
        props = feature.get("properties") or {}
        coords = (feature.get("geometry") or {}).get("coordinates") or []
        if len(coords) < 2:
            continue
        country_code = str(props.get("countrycode") or "").upper()
        country = str(props.get("country") or "").lower()
        if country_code and country_code != "IN":
            continue
        if not country_code and country and country != "india":
            continue

        name = props.get("name") or props.get("street") or props.get("city")
        if not name:
            continue
        subtitle_parts = [
            str(props[k])
            for k in ("locality", "district", "city", "state")
            if props.get(k) and str(props[k]) != str(name)
        ]
        items.append(
            PlaceAutocompleteItem(
                kind="place",
                id=None,
                name=str(name),
                name_bn=None,
                lat=float(coords[1]),
                lng=float(coords[0]),
                type=props.get("osm_value"),
                landmark_hint=None,
                subtitle=", ".join(dict.fromkeys(subtitle_parts)) or None,
            )
        )
        if len(items) >= PHOTON_LIMIT:
            break
    return items


def _fetch_photon_places(
    query: str,
    lang: Lang,
    photon_url: str,
    http_client: httpx.Client | None = None,
) -> list[PlaceAutocompleteItem]:
    cache_key = (query.strip().lower(), lang)
    if cache_key in _photon_cache:
        return _photon_cache[cache_key]

    if not photon_url:
        return []

    url = f"{photon_url.rstrip('/')}/api"
    params = {
        "q": query.strip(),
        "limit": PHOTON_LIMIT,
        "lat": KOLKATA_LAT,
        "lon": KOLKATA_LNG,
        "lang": lang if lang == "en" else "en",
    }

    try:
        if http_client is not None:
            response = http_client.get(url, params=params, timeout=3.0)
        else:
            with httpx.Client(timeout=3.0) as client:
                response = client.get(url, params=params)
        response.raise_for_status()
        payload = response.json()
    except (httpx.HTTPError, ValueError):
        return []

    items = _parse_photon_features(payload.get("features") or [])
    _photon_cache[cache_key] = items
    return items


def autocomplete_places(
    conn: Connection,
    *,
    query: str,
    lang: Lang = "en",
    photon_url: str = "",
    http_client: httpx.Client | None = None,
) -> list[PlaceAutocompleteItem]:
    """Return up to 6 verified stops first, then up to 5 cached India-filtered Photon places."""
    cleaned = query.strip()
    if len(cleaned) < MIN_QUERY_LEN:
        return []

    stop_rows = read_queries.autocomplete_stops(conn, cleaned, limit=OWN_STOPS_LIMIT)
    results = [_localize_stop_item(row, lang) for row in stop_rows]

    if len(results) < OWN_STOPS_LIMIT and len(cleaned) >= PHOTON_MIN_QUERY_LEN:
        places = _fetch_photon_places(cleaned, lang, photon_url, http_client=http_client)
        results.extend(places)

    return results
