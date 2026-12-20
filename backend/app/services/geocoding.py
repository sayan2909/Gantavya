from typing import Any

import httpx
from cachetools import TTLCache
from psycopg import Connection

from app.db.queries import reads as read_queries
from app.schemas.common import Lang
from app.schemas.reads import PlaceAutocompleteItem, ReversePlaceResponse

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
_reverse_cache: TTLCache[tuple[float, float, str], ReversePlaceResponse] = TTLCache(
    maxsize=1024,
    ttl=PHOTON_TTL_SECONDS,
)


def clear_photon_cache() -> None:
    """Clear the in-memory Photon geocoding cache (useful in tests)."""
    _photon_cache.clear()
    _reverse_cache.clear()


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


def _parse_nominatim_places(items_raw: list[dict[str, Any]]) -> list[PlaceAutocompleteItem]:
    items: list[PlaceAutocompleteItem] = []
    for row in items_raw:
        try:
            lat = float(row["lat"])
            lng = float(row["lon"])
        except (KeyError, TypeError, ValueError):
            continue
        addr = row.get("address") or {}
        raw_display = str(row.get("display_name") or "")
        display_parts = [p.strip() for p in raw_display.split(",") if p.strip()]
        name = (
            row.get("name")
            or addr.get("city")
            or addr.get("town")
            or addr.get("village")
            or (display_parts[0] if display_parts else None)
        )
        if not name:
            continue
        sub_parts = [
            str(addr[k]).strip()
            for k in ("suburb", "county", "state_district", "state")
            if addr.get(k) and str(addr[k]).strip() != str(name).strip()
        ]
        if not sub_parts and len(display_parts) > 1:
            sub_parts = display_parts[1:3]
        items.append(
            PlaceAutocompleteItem(
                kind="place",
                id=None,
                name=str(name).strip(),
                name_bn=None,
                lat=lat,
                lng=lng,
                type=row.get("type"),
                landmark_hint=None,
                subtitle=", ".join(dict.fromkeys(sub_parts[:2])) or None,
            )
        )
        if len(items) >= PHOTON_LIMIT:
            break
    return items


def _fetch_nominatim_places(query: str) -> list[PlaceAutocompleteItem]:
    try:
        with httpx.Client(timeout=4.0) as client:
            response = client.get(
                "https://nominatim.openstreetmap.org/search",
                params={
                    "q": query.strip(),
                    "format": "jsonv2",
                    "limit": PHOTON_LIMIT,
                    "countrycodes": "in",
                    "addressdetails": 1,
                },
                headers={"User-Agent": "Gantavya/1.0"},
            )
        response.raise_for_status()
        payload = response.json()
        if isinstance(payload, list):
            return _parse_nominatim_places(payload)
    except (httpx.HTTPError, ValueError):
        return []
    return []


def _fetch_photon_places(
    query: str,
    lang: Lang,
    photon_url: str,
    http_client: httpx.Client | None = None,
) -> list[PlaceAutocompleteItem]:
    cache_key = (query.strip().lower(), lang)
    if cache_key in _photon_cache:
        return _photon_cache[cache_key]

    items: list[PlaceAutocompleteItem] = []
    if photon_url:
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
                response = http_client.get(url, params=params, timeout=2.5)
            else:
                with httpx.Client(timeout=2.5) as client:
                    response = client.get(url, params=params)
            response.raise_for_status()
            payload = response.json()
            items = _parse_photon_features(payload.get("features") or [])
        except (httpx.HTTPError, ValueError):
            items = []

    if not items and http_client is None:
        items = _fetch_nominatim_places(query)

    if items:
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


def _format_reverse_name(props: dict[str, Any]) -> tuple[str | None, str | None]:
    parts: list[str] = []
    for key in ("name", "street", "locality", "suburb", "district", "city", "town", "state"):
        val = props.get(key)
        if not val:
            continue
        text = str(val).strip()
        if text and text not in parts:
            parts.append(text)
    if not parts:
        return None, None
    primary = ", ".join(parts[:2])
    subtitle = ", ".join(parts[2:4]) or None
    return primary, subtitle


def reverse_geocode_place(
    conn: Connection,
    *,
    lat: float,
    lng: float,
    lang: Lang = "en",
    photon_url: str = "",
    http_client: httpx.Client | None = None,
) -> ReversePlaceResponse:
    """Resolve coordinates to a nearby stop or human-readable Photon place name."""
    near_stops = read_queries.find_near_stops(conn, lat, lng, radius_m=400.0, limit=1)
    if near_stops:
        stop = near_stops[0]
        return ReversePlaceResponse(
            name=str(stop["name"]),
            name_bn=stop.get("name_bn"),
            subtitle=stop.get("landmark_hint_bn")
            if lang == "bn" and stop.get("landmark_hint_bn")
            else stop.get("landmark_hint"),
            stop_id=str(stop["id"]),
            lat=lat,
            lng=lng,
        )

    cache_key = (round(lat, 4), round(lng, 4), lang)
    if cache_key in _reverse_cache:
        cached = _reverse_cache[cache_key]
        return cached.model_copy(update={"lat": lat, "lng": lng})

    fallback_name = "বর্তমান অবস্থান" if lang == "bn" else "Current location"
    if photon_url:
        url = f"{photon_url.rstrip('/')}/reverse"
        params = {"lat": lat, "lon": lng, "lang": "en"}
        try:
            if http_client is not None:
                response = http_client.get(url, params=params, timeout=2.5)
            else:
                with httpx.Client(timeout=2.5) as client:
                    response = client.get(url, params=params)
            response.raise_for_status()
            payload = response.json()
            for feature in payload.get("features") or []:
                props = feature.get("properties") or {}
                primary, subtitle = _format_reverse_name(props)
                if primary:
                    result = ReversePlaceResponse(
                        name=primary,
                        subtitle=subtitle,
                        lat=lat,
                        lng=lng,
                    )
                    _reverse_cache[cache_key] = result
                    return result
        except (httpx.HTTPError, ValueError):
            pass

    if http_client is None:
        try:
            with httpx.Client(timeout=4.0) as client:
                nom = client.get(
                    "https://nominatim.openstreetmap.org/reverse",
                    params={
                        "lat": lat,
                        "lon": lng,
                        "format": "jsonv2",
                        "addressdetails": 1,
                    },
                    headers={"User-Agent": "Gantavya/1.0"},
                )
            nom.raise_for_status()
            nom_json = nom.json()
            addr = nom_json.get("address") or {}
            nom_parts: list[str] = []
            for key in (
                "neighbourhood",
                "suburb",
                "city_district",
                "town",
                "city",
                "state_district",
                "state",
            ):
                val = addr.get(key)
                if val and str(val).strip() not in nom_parts:
                    nom_parts.append(str(val).strip())
            if nom_parts:
                result = ReversePlaceResponse(
                    name=", ".join(nom_parts[:2]),
                    subtitle=", ".join(nom_parts[2:4]) or None,
                    lat=lat,
                    lng=lng,
                )
                _reverse_cache[cache_key] = result
                return result
        except (httpx.HTTPError, ValueError):
            pass

    return ReversePlaceResponse(name=fallback_name, lat=lat, lng=lng)
