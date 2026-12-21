import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import { createApp } from "../src/app.js";
import { createSettings } from "../src/core/config.js";
import { autocompletePlaces, clearPhotonCache } from "../src/services/geocoding.js";
import { haversineM } from "../src/services/routing.js";
import { jsonFetch, withServer } from "./helpers.js";

function simRatio(a, b) {
  if (a === b) return 1.0;
  if (!a || !b) return 0.0;
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  let lcs = 0;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (a[i - 1] === b[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
        if (dp[i][j] > lcs) lcs = dp[i][j];
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }
  return (2.0 * lcs) / (m + n);
}

class FakeReadConn {
  constructor() {
    this.sealdahId = "11111111-1111-1111-1111-111111111111";
    this.totoId = "22222222-2222-2222-2222-222222222222";
    this.legId = "33333333-3333-3333-3333-333333333333";
    this.stops = [
      {
        id: this.sealdahId,
        name: "Sealdah Station",
        name_bn: "শিয়ালদহ স্টেশন",
        aliases: ["Sealdah", "Sealdaha"],
        search_text: "sealdah station শিয়ালদহ স্টেশন sealdah sealdaha",
        type: "station",
        lat: 22.5697,
        lng: 88.3704,
        landmark_hint: "Main entrance faces the flyover",
        landmark_hint_bn: "মূল গেট ফ্লাইওভারের দিকে",
        photo_urls: [],
        zone: "kolkata",
        region_code: "WB",
        last_verified_at: new Date("2026-12-14T00:00:00Z"),
      },
      {
        id: this.totoId,
        name: "Example Toto Stand",
        name_bn: "উদাহরণ টোটো স্ট্যান্ড",
        aliases: ["Example Stand"],
        search_text: "example toto stand উদাহরণ টোটো স্ট্যান্ড example stand",
        type: "toto_stand",
        lat: 22.5715,
        lng: 88.3742,
        landmark_hint: "Opposite main exit",
        landmark_hint_bn: "প্রধান গেটের বিপরীতে",
        photo_urls: [],
        zone: "kolkata",
        region_code: "WB",
        last_verified_at: new Date("2026-12-14T00:00:00Z"),
      },
    ];
  }

  async query(sql, params = []) {
    const normalized = sql.replace(/\s+/g, " ").trim();

    if (normalized.includes("similarity(search_text")) {
      const q = String(params[2]).toLowerCase();
      const scored = [];
      for (const stop of this.stops) {
        const prefix = stop.name.toLowerCase().startsWith(q) || stop.search_text.startsWith(q);
        const sim = Math.max(...stop.search_text.split(" ").map((tok) => simRatio(q, tok)));
        if (prefix || sim >= 0.65) {
          scored.push({ tier: prefix ? 0 : 1, sim, stop });
        }
      }
      scored.sort((a, b) => a.tier - b.tier || b.sim - a.sim);
      return { rows: scored.slice(0, Number(params[6])).map((i) => i.stop) };
    }

    if (normalized.includes("ST_DWithin(")) {
      const lng = Number(params[0]);
      const lat = Number(params[1]);
      const radius = Number(params[4]);
      const stopType = params[5] ?? null;
      const found = [];
      for (const stop of this.stops) {
        if (stopType !== null && stop.type !== stopType) continue;
        const dist = haversineM(lat, lng, stop.lat, stop.lng);
        if (dist <= radius) found.push({ ...stop, distance_m: dist });
      }
      found.sort((a, b) => a.distance_m - b.distance_m);
      return { rows: found.slice(0, Number(params[7])) };
    }

    if (normalized.includes("FROM stops WHERE id = $1")) {
      const stop = this.stops.find((s) => s.id === String(params[0]));
      return { rows: stop ? [stop] : [] };
    }

    if (normalized.includes("FROM legs l JOIN stops ts")) {
      if (String(params[0]) !== this.sealdahId) return { rows: [] };
      return {
        rows: [
          {
            id: this.legId,
            mode: "toto",
            operator: null,
            vehicle_type: "toto",
            fare_basis: "per_person",
            fare_type: "negotiated",
            official_fare: null,
            seed_fare_low: 10,
            seed_fare_high: 15,
            typical_minutes: 10,
            distance_km: 1.5,
            reliability: 0.8,
            last_verified_at: new Date("2026-12-14T00:00:00Z"),
            to_id: this.totoId,
            to_name: "Example Toto Stand",
            to_name_bn: "উদাহরণ টোটো স্ট্যান্ড",
            to_lat: 22.5715,
            to_lng: 88.3742,
            to_landmark_hint: "Opposite main exit",
            to_landmark_hint_bn: "প্রধান গেটের বিপরীতে",
            lf_median: null,
            lf_low: null,
            lf_high: null,
            lf_n_reports: 0,
            lf_confidence: null,
            lf_possible_change: false,
            ls_schedule_type: "fills_up",
            ls_params: { first: "05:30", last: "22:00" },
          },
        ],
      };
    }

    if (normalized.includes("FROM fare_observations fo")) {
      return { rows: [] };
    }

    if (normalized.includes("FROM legs l JOIN stops fs")) {
      if (String(params[0]) !== this.legId) return { rows: [] };
      return {
        rows: [
          {
            id: this.legId,
            mode: "toto",
            operator: null,
            vehicle_type: "toto",
            fare_basis: "per_person",
            fare_type: "negotiated",
            official_fare: null,
            seed_fare_low: 10,
            seed_fare_high: 15,
            typical_minutes: 10,
            distance_km: 1.5,
            reliability: 0.8,
            directions: [{ en: "Exit by main gate", bn: "প্রধান গেট দিয়ে বের হন" }],
            notes: null,
            last_verified_at: new Date("2026-12-14T00:00:00Z"),
            from_id: this.sealdahId,
            from_name: "Sealdah Station",
            from_name_bn: "শিয়ালদহ স্টেশন",
            from_lat: 22.5697,
            from_lng: 88.3704,
            from_landmark_hint: "Main entrance faces the flyover",
            from_landmark_hint_bn: "মূল গেট ফ্লাইওভারের দিকে",
            to_id: this.totoId,
            to_name: "Example Toto Stand",
            to_name_bn: "উদাহরণ টোটো স্ট্যান্ড",
            to_lat: 22.5715,
            to_lng: 88.3742,
            to_landmark_hint: "Opposite main exit",
            to_landmark_hint_bn: "প্রধান গেটের বিপরীতে",
            lf_median: 12,
            lf_low: 10,
            lf_high: 15,
            lf_n_reports: 4,
            lf_confidence: "good",
            lf_possible_change: false,
            ls_schedule_type: "fills_up",
            ls_params: { first: "05:30" },
          },
        ],
      };
    }

    if (normalized.includes("FROM fare_observations WHERE leg_id = $1")) {
      return {
        rows: [
          {
            id: "44444444-4444-4444-4444-444444444444",
            leg_id: this.legId,
            amount: 12,
            fare_basis: "per_person",
            vehicle_type: "toto",
            time_band: "morning",
            traveled_at: new Date("2026-12-14T08:30:00Z"),
            source: "community",
          },
        ],
      };
    }

    if (normalized.includes("GROUP BY s.id ORDER BY outgoing_leg_count")) {
      return { rows: [{ ...this.stops[0], outgoing_leg_count: 1 }] };
    }

    if (normalized.includes("AS stops_count")) {
      return {
        rows: [
          {
            stops_count: 2,
            legs_count: 1,
            fare_observations_count: 1,
            route_pages_count: 1,
          },
        ],
      };
    }

    if (normalized.includes("GROUP BY 1")) {
      return { rows: [{ confidence: "good", cnt: 1 }] };
    }

    return { rows: [] };
  }
}

function makeReadApp() {
  clearPhotonCache();
  const app = createApp(createSettings({ photonUrl: "" }));
  const conn = new FakeReadConn();
  app.locals.dbOverride = conn;
  return { app, conn };
}

test("autocomplete trigram misspelling and Bengali", async () => {
  const { app } = makeReadApp();
  await withServer(app, async (baseUrl) => {
    const resp = await jsonFetch(`${baseUrl}/api/v1/places/autocomplete?q=sealdha&lang=bn`);
    assert.equal(resp.status, 200);
    const items = resp.json.results;
    assert.equal(items.length, 1);
    assert.equal(items[0].kind, "stop");
    assert.equal(items[0].name, "Sealdah Station");
    assert.equal(items[0].name_bn, "শিয়ালদহ স্টেশন");
    assert.equal(items[0].landmark_hint, "মূল গেট ফ্লাইওভারের দিকে");
  });
});

test("stops near ordering", async () => {
  const { app } = makeReadApp();
  await withServer(app, async (baseUrl) => {
    const resp = await jsonFetch(`${baseUrl}/api/v1/stops?near=22.5712,88.3738&radius=1000`);
    assert.equal(resp.status, 200);
    const stops = resp.json.stops;
    assert.equal(stops.length, 2);
    assert.equal(stops[0].name, "Example Toto Stand");
    assert.equal(stops[1].name, "Sealdah Station");
    assert.ok(stops[0].distance_m < stops[1].distance_m);
  });
});

test("stop detail with no photos", async () => {
  const { app, conn } = makeReadApp();
  await withServer(app, async (baseUrl) => {
    const resp = await jsonFetch(`${baseUrl}/api/v1/stops/${conn.sealdahId}`);
    assert.equal(resp.status, 200);
    assert.deepEqual(resp.json.photo_urls, []);
    assert.equal(resp.json.outgoing_legs.length, 1);
    assert.equal(resp.json.outgoing_legs[0].fare.confidence, "unverified");
  });
});

test("unknown stop and leg return standard 404", async () => {
  const { app } = makeReadApp();
  const missingId = crypto.randomUUID();
  await withServer(app, async (baseUrl) => {
    const stopResp = await jsonFetch(`${baseUrl}/api/v1/stops/${missingId}`);
    const legResp = await jsonFetch(`${baseUrl}/api/v1/legs/${missingId}`);
    assert.equal(stopResp.status, 404);
    assert.equal(stopResp.json.error.code, "not_found");
    assert.equal(legResp.status, 404);
    assert.equal(legResp.json.error.code, "not_found");
  });
});

test("leg detail, hubs, and coverage", async () => {
  const { app, conn } = makeReadApp();
  await withServer(app, async (baseUrl) => {
    const legResp = await jsonFetch(`${baseUrl}/api/v1/legs/${conn.legId}?lang=bn`);
    const hubsResp = await jsonFetch(`${baseUrl}/api/v1/hubs`);
    const covResp = await jsonFetch(`${baseUrl}/api/v1/coverage`);

    assert.equal(legResp.status, 200);
    assert.deepEqual(legResp.json.directions, ["প্রধান গেট দিয়ে বের হন"]);
    assert.equal(legResp.json.fare.confidence, "good");

    assert.equal(hubsResp.status, 200);
    assert.equal(hubsResp.json.hubs[0].outgoing_leg_count, 1);

    assert.equal(covResp.status, 200);
    assert.equal(covResp.json.confidence_mix.good, 1);
  });
});

test("photon fallback India filter and cache", async () => {
  clearPhotonCache();
  let calls = 0;
  const fakeFetch = async () => {
    calls += 1;
    return new Response(
      JSON.stringify({
        features: [
          {
            geometry: { coordinates: [88.36, 22.57] },
            properties: {
              name: "Salt Lake Sector V",
              city: "Kolkata",
              countrycode: "IN",
            },
          },
          {
            geometry: { coordinates: [13.4, 52.5] },
            properties: {
              name: "Berlin Place",
              countrycode: "DE",
            },
          },
        ],
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  };

  const conn = new FakeReadConn();
  const first = await autocompletePlaces(conn, {
    query: "sector v",
    lang: "en",
    photonUrl: "https://photon.example",
    fetchFn: fakeFetch,
  });
  const second = await autocompletePlaces(conn, {
    query: "sector v",
    lang: "en",
    photonUrl: "https://photon.example",
    fetchFn: fakeFetch,
  });

  assert.equal(calls, 1);
  assert.equal(first.length, 1);
  assert.equal(first[0].kind, "place");
  assert.equal(first[0].name, "Salt Lake Sector V");
  assert.deepEqual(second, first);
  clearPhotonCache();
});
