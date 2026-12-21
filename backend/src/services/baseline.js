import { buildBookingLinks } from "./deeplinks.js";
import { DETOUR, haversineM } from "./routing.js";

export const BASELINE_MODES = ["auto", "bike_taxi", "yellow_taxi", "app_cab"];
export const SHORT_DIST_THRESHOLD_KM = 60.0;
export const SPEED_SHORT_KMH = 25.0;
export const SPEED_LONG_KMH = 40.0;
export const BAND_LOW_FACTOR = 0.85;
export const BAND_HIGH_FACTOR = 1.25;
export const BASELINE_NOTICE =
  "We do not have local transport data for this stretch yet. Add what you know.";

function round2(n) {
  return Math.round(n * 100) / 100;
}

async function orsRouteDistanceMinutes(
  originLat,
  originLng,
  destLat,
  destLng,
  orsApiKey,
  fetchFn = fetch,
) {
  if (!orsApiKey) return null;
  const params = new URLSearchParams({
    start: `${originLng},${originLat}`,
    end: `${destLng},${destLat}`,
  });
  const url = `https://api.openrouteservice.org/v2/directions/driving-car?${params.toString()}`;
  try {
    const resp = await fetchFn(url, {
      headers: { Authorization: orsApiKey },
      signal: AbortSignal.timeout(4000),
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    const summary = data?.features?.[0]?.properties?.summary;
    if (!summary) return null;
    const distKm = Number(summary.distance) / 1000.0;
    const minutes = Math.max(1, Math.round(Number(summary.duration) / 60.0));
    if (Number.isNaN(distKm) || Number.isNaN(minutes)) return null;
    return [distKm, minutes];
  } catch {
    return null;
  }
}

export async function estimateDistanceAndMinutes(
  originLat,
  originLng,
  destLat,
  destLng,
  { orsApiKey = "", fetchFn = fetch } = {},
) {
  const ors = await orsRouteDistanceMinutes(
    originLat,
    originLng,
    destLat,
    destLng,
    orsApiKey,
    fetchFn,
  );
  if (ors !== null) return ors;

  const straightKm = haversineM(originLat, originLng, destLat, destLng) / 1000.0;
  const roadKm = straightKm * DETOUR;
  const speed = roadKm < SHORT_DIST_THRESHOLD_KM ? SPEED_SHORT_KMH : SPEED_LONG_KMH;
  const minutes = roadKm > 0 ? Math.max(1, Math.round((roadKm / speed) * 60.0)) : 1;
  return [round2(roadKm), minutes];
}

async function fetchStateRates(conn, regionCode) {
  const regionUpper = String(regionCode || "IN").toUpperCase();
  const res = await conn.query(
    `
    SELECT region_code, mode, base, per_km, min_fare
    FROM state_rates
    WHERE region_code IN ($1, 'IN')
      AND mode = ANY($2::text[])
    `,
    [regionUpper, BASELINE_MODES],
  );
  const selected = new Map();
  for (const row of res.rows) {
    const mode = String(row.mode);
    if (row.region_code === regionUpper || !selected.has(mode)) {
      selected.set(mode, row);
    }
  }
  return selected;
}

export async function buildBaselineJourney(
  conn,
  {
    originRef,
    destRef,
    originRegion = "IN",
    groupSize = 1,
    orsApiKey = "",
    fetchFn = fetch,
  },
) {
  const [distanceKm, minutes] = await estimateDistanceAndMinutes(
    originRef.lat,
    originRef.lng,
    destRef.lat,
    destRef.lng,
    { orsApiKey, fetchFn },
  );

  const rates = await fetchStateRates(conn, originRegion);
  const legs = [];
  const primaryPpFares = [];

  for (const mode of BASELINE_MODES) {
    const rate = rates.get(mode);
    if (!rate) continue;
    const raw = Math.max(
      Number(rate.min_fare),
      Number(rate.base) + Number(rate.per_km) * distanceKm,
    );
    const med = round2(raw);
    const low = round2(raw * BAND_LOW_FACTOR);
    const high = round2(raw * BAND_HIGH_FACTOR);
    const basis = mode === "bike_taxi" ? "per_person" : "per_vehicle";
    const divisor = basis === "per_vehicle" ? Number(groupSize) : 1.0;

    legs.push({
      leg_id: null,
      mode,
      from: originRef,
      to: destRef,
      minutes,
      wait_minutes: 5,
      fare: {
        median: med,
        low,
        high,
        basis,
        type: mode === "bike_taxi" || mode === "app_cab" ? "app_estimate" : "negotiated",
        confidence: "unverified",
        n_reports: 0,
        possible_change: false,
        last_verified_at: null,
      },
      schedule_note: "estimated alternative",
      directions: [],
      photo_url: null,
    });
    primaryPpFares.push([
      round2(med / divisor),
      round2(low / divisor),
      round2(high / divisor),
    ]);
  }

  let tier;
  let journeyFare;
  if (legs.length > 0) {
    tier = 2;
    const [ppMed, ppLow, ppHigh] = primaryPpFares.reduce((best, cur) =>
      cur[0] < best[0] ? cur : best,
    );
    journeyFare = {
      ticket_total: 0.0,
      true_cost: ppMed,
      low: ppLow,
      high: ppHigh,
      confidence: "unverified",
    };
  } else {
    tier = 3;
    legs.push({
      leg_id: null,
      mode: "app_cab",
      from: originRef,
      to: destRef,
      minutes,
      wait_minutes: 5,
      fare: null,
      schedule_note: "map estimate only",
      directions: [],
      photo_url: null,
    });
    journeyFare = {
      ticket_total: null,
      true_cost: null,
      low: null,
      high: null,
      confidence: "unverified",
    };
  }

  return {
    id: "j-baseline-1",
    label: null,
    tier,
    total_minutes: minutes + 5,
    wait_minutes: 5,
    transfers: 0,
    fare: journeyFare,
    reliability: 0.5,
    legs,
    booking_links: buildBookingLinks(originRef.lat, originRef.lng, destRef.lat, destRef.lng, {
      distanceKm,
    }),
    notice: BASELINE_NOTICE,
  };
}
