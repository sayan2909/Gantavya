import { TTLCache } from "../core/ttlCache.js";
import * as readQueries from "../db/queries/reads.js";

export const KOLKATA_LAT = 22.5726;
export const KOLKATA_LNG = 88.3639;
export const PHOTON_TTL_MS = 24 * 60 * 60 * 1000;
export const MIN_QUERY_LEN = 2;
export const PHOTON_MIN_QUERY_LEN = 3;
export const OWN_STOPS_LIMIT = 6;
export const PHOTON_LIMIT = 5;

const photonCache = new TTLCache({ maxsize: 1024, ttlMs: PHOTON_TTL_MS });
const reverseCache = new TTLCache({ maxsize: 1024, ttlMs: PHOTON_TTL_MS });

export function clearPhotonCache() {
  photonCache.clear();
  reverseCache.clear();
}

function localizeStopItem(row, lang) {
  const landmark =
    lang === "en" ? (row.landmark_hint ?? null) : (row.landmark_hint_bn || row.landmark_hint || null);
  return {
    kind: "stop",
    id: String(row.id),
    name: String(row.name),
    name_bn: row.name_bn ?? null,
    lat: Number(row.lat),
    lng: Number(row.lng),
    type: row.type ?? null,
    landmark_hint: landmark,
  };
}

function parsePhotonFeatures(features) {
  const items = [];
  for (const feature of features || []) {
    const props = feature?.properties || {};
    const coords = feature?.geometry?.coordinates || [];
    if (coords.length < 2) continue;

    const countryCode = String(props.countrycode || "").toUpperCase();
    const country = String(props.country || "").toLowerCase();
    if (countryCode && countryCode !== "IN") continue;
    if (!countryCode && country && country !== "india") continue;

    const name = props.name || props.street || props.city;
    if (!name) continue;

    const subtitleParts = [];
    const seen = new Set();
    for (const k of ["locality", "district", "city", "state"]) {
      const v = props[k];
      if (v && String(v) !== String(name) && !seen.has(String(v))) {
        seen.add(String(v));
        subtitleParts.push(String(v));
      }
    }

    items.push({
      kind: "place",
      id: null,
      name: String(name),
      name_bn: null,
      lat: Number(coords[1]),
      lng: Number(coords[0]),
      type: props.osm_value ?? null,
      landmark_hint: null,
      subtitle: subtitleParts.join(", ") || null,
    });
    if (items.length >= PHOTON_LIMIT) break;
  }
  return items;
}

function parseNominatimPlaces(itemsRaw) {
  const items = [];
  for (const row of itemsRaw || []) {
    const lat = Number(row?.lat);
    const lng = Number(row?.lon);
    if (Number.isNaN(lat) || Number.isNaN(lng)) continue;

    const addr = row?.address || {};
    const rawDisplay = String(row?.display_name || "");
    const displayParts = rawDisplay
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    const name =
      row?.name ||
      addr.city ||
      addr.town ||
      addr.village ||
      (displayParts.length > 0 ? displayParts[0] : null);
    if (!name) continue;

    const subParts = [];
    for (const k of ["suburb", "county", "state_district", "state"]) {
      const v = addr[k];
      if (v && String(v).trim() !== String(name).trim()) {
        subParts.push(String(v).trim());
      }
    }
    const finalSubs = subParts.length > 0 ? subParts : displayParts.slice(1, 3);
    const dedupSubs = [...new Set(finalSubs.slice(0, 2))];

    items.push({
      kind: "place",
      id: null,
      name: String(name).trim(),
      name_bn: null,
      lat,
      lng,
      type: row?.type ?? null,
      landmark_hint: null,
      subtitle: dedupSubs.join(", ") || null,
    });
    if (items.length >= PHOTON_LIMIT) break;
  }
  return items;
}

async function fetchNominatimPlaces(query) {
  try {
    const params = new URLSearchParams({
      q: query.trim(),
      format: "jsonv2",
      limit: String(PHOTON_LIMIT),
      countrycodes: "in",
      addressdetails: "1",
    });
    const resp = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
      headers: { "User-Agent": "Gantavya/1.0" },
      signal: AbortSignal.timeout(4000),
    });
    if (!resp.ok) return [];
    const payload = await resp.json();
    return Array.isArray(payload) ? parseNominatimPlaces(payload) : [];
  } catch {
    return [];
  }
}

async function fetchPhotonPlaces(query, lang, photonUrl, fetchFn = null) {
  const cacheKey = `${query.trim().toLowerCase()}\0${lang}`;
  const cached = photonCache.get(cacheKey);
  if (cached !== undefined) return cached;

  let items = [];
  if (photonUrl) {
    const params = new URLSearchParams({
      q: query.trim(),
      limit: String(PHOTON_LIMIT),
      lat: String(KOLKATA_LAT),
      lon: String(KOLKATA_LNG),
      lang: lang === "en" ? "en" : "en",
    });
    const url = `${photonUrl.replace(/\/+$/, "")}/api?${params.toString()}`;
    const runner = fetchFn || fetch;
    try {
      const resp = await runner(url, { signal: AbortSignal.timeout(2500) });
      if (resp.ok) {
        const payload = await resp.json();
        items = parsePhotonFeatures(payload?.features || []);
      }
    } catch {
      items = [];
    }
  }

  if (items.length === 0 && !fetchFn) {
    items = await fetchNominatimPlaces(query);
  }

  if (items.length > 0) {
    photonCache.set(cacheKey, items);
  }
  return items;
}

export async function autocompletePlaces(
  conn,
  { query, lang = "en", photonUrl = "", fetchFn = null },
) {
  const cleaned = query.trim();
  if (cleaned.length < MIN_QUERY_LEN) return [];

  const stopRows = await readQueries.autocompleteStops(conn, cleaned, OWN_STOPS_LIMIT);
  const results = stopRows.map((row) => localizeStopItem(row, lang));

  if (results.length < OWN_STOPS_LIMIT && cleaned.length >= PHOTON_MIN_QUERY_LEN) {
    const places = await fetchPhotonPlaces(cleaned, lang, photonUrl, fetchFn);
    results.push(...places);
  }

  return results;
}

function formatReverseName(props) {
  const parts = [];
  for (const key of [
    "name",
    "street",
    "locality",
    "suburb",
    "district",
    "city",
    "town",
    "state",
  ]) {
    const val = props?.[key];
    if (!val) continue;
    const text = String(val).trim();
    if (text && !parts.includes(text)) {
      parts.push(text);
    }
  }
  if (parts.length === 0) return [null, null];
  return [parts.slice(0, 2).join(", "), parts.slice(2, 4).join(", ") || null];
}

export async function reverseGeocodePlace(
  conn,
  { lat, lng, lang = "en", photonUrl = "", fetchFn = null },
) {
  const nearStops = await readQueries.findNearStops(conn, lat, lng, 400.0, null, 1);
  if (nearStops.length > 0) {
    const stop = nearStops[0];
    return {
      name: String(stop.name),
      name_bn: stop.name_bn ?? null,
      subtitle:
        lang === "bn" && stop.landmark_hint_bn
          ? stop.landmark_hint_bn
          : (stop.landmark_hint ?? null),
      stop_id: String(stop.id),
      lat,
      lng,
    };
  }

  const cacheKey = `${lat.toFixed(4)}\0${lng.toFixed(4)}\0${lang}`;
  const cached = reverseCache.get(cacheKey);
  if (cached !== undefined) {
    return { ...cached, lat, lng };
  }

  const fallbackName = lang === "bn" ? "বর্তমান অবস্থান" : "Current location";
  if (photonUrl) {
    const params = new URLSearchParams({
      lat: String(lat),
      lon: String(lng),
      lang: "en",
    });
    const url = `${photonUrl.replace(/\/+$/, "")}/reverse?${params.toString()}`;
    const runner = fetchFn || fetch;
    try {
      const resp = await runner(url, { signal: AbortSignal.timeout(2500) });
      if (resp.ok) {
        const payload = await resp.json();
        for (const feature of payload?.features || []) {
          const [primary, subtitle] = formatReverseName(feature?.properties || {});
          if (primary) {
            const result = { name: primary, subtitle, lat, lng };
            reverseCache.set(cacheKey, result);
            return result;
          }
        }
      }
    } catch {
      // fall through to Nominatim
    }
  }

  if (!fetchFn) {
    try {
      const params = new URLSearchParams({
        lat: String(lat),
        lon: String(lng),
        format: "jsonv2",
        addressdetails: "1",
      });
      const resp = await fetch(`https://nominatim.openstreetmap.org/reverse?${params.toString()}`, {
        headers: { "User-Agent": "Gantavya/1.0" },
        signal: AbortSignal.timeout(4000),
      });
      if (resp.ok) {
        const nomJson = await resp.json();
        const addr = nomJson?.address || {};
        const nomParts = [];
        for (const key of [
          "neighbourhood",
          "suburb",
          "city_district",
          "town",
          "city",
          "state_district",
          "state",
        ]) {
          const val = addr[key];
          if (val && !nomParts.includes(String(val).trim())) {
            nomParts.push(String(val).trim());
          }
        }
        if (nomParts.length > 0) {
          const result = {
            name: nomParts.slice(0, 2).join(", "),
            subtitle: nomParts.slice(2, 4).join(", ") || null,
            lat,
            lng,
          };
          reverseCache.set(cacheKey, result);
          return result;
        }
      }
    } catch {
      // fall through to fallback
    }
  }

  return { name: fallbackName, lat, lng };
}
