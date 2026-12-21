import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../src/app.js";
import { createSettings } from "../src/core/config.js";
import { aggregateLegFare } from "../src/services/fares.js";
import { jsonFetch, withServer } from "./helpers.js";

const NOW = new Date("2026-12-14T12:00:00Z");

function makeObs(
  obsId,
  amount,
  {
    daysAgo = 1,
    source = "community",
    deviceId = null,
    fareBasis = "per_person",
    waitedMin = null,
  } = {},
) {
  return {
    id: obsId,
    leg_id: "leg-1",
    amount,
    fare_basis: fareBasis,
    traveled_at: new Date(NOW.getTime() - daysAgo * 86_400_000),
    source,
    device_id: deviceId,
    status: "accepted",
    waited_min: waitedMin,
  };
}

test("official leg ignores bad report and flags change", () => {
  const leg = { id: "leg-1", fare_basis: "per_person", fare_type: "fixed", official_fare: 15.0 };
  const obs = [
    makeObs("o1", 25.0, { daysAgo: 2, deviceId: "d1" }),
    makeObs("o2", 25.0, { daysAgo: 3, deviceId: "d2" }),
    makeObs("o3", 24.0, { daysAgo: 4, deviceId: "d3" }),
  ];

  const result = aggregateLegFare(leg, obs, { now: NOW });
  assert.equal(result.median, 15.0);
  assert.equal(result.low, 15.0);
  assert.equal(result.high, 15.0);
  assert.equal(result.confidence, "official");
  assert.equal(result.create_fare_change_report, true);
});

test("zero reports gives unverified from seed", () => {
  const leg = {
    id: "leg-1",
    fare_basis: "per_person",
    fare_type: "negotiated",
    seed_fare_low: 10.0,
    seed_fare_high: 20.0,
  };

  const result = aggregateLegFare(leg, [], { now: NOW });
  assert.equal(result.median, 15.0);
  assert.equal(result.low, 10.0);
  assert.equal(result.high, 20.0);
  assert.equal(result.confidence, "unverified");
  assert.equal(result.n_reports, 0);
});

test("two reports give early", () => {
  const leg = { id: "leg-1", fare_basis: "per_person", fare_type: "negotiated" };
  const obs = [
    makeObs("o1", 20.0, { deviceId: "d1", waitedMin: 6.0 }),
    makeObs("o2", 22.0, { deviceId: "d2", waitedMin: 10.0 }),
  ];

  const result = aggregateLegFare(leg, obs, { now: NOW });
  assert.equal(result.confidence, "early");
  assert.equal(result.n_distinct_reporters, 2);
  assert.equal(result.low, 20.0);
  assert.equal(result.high, 22.0);
  assert.equal(result.median_wait_min, 8.0);
});

test("six spread reports give strong", () => {
  const leg = { id: "leg-1", fare_basis: "per_person", fare_type: "negotiated" };
  const obs = [
    makeObs("o1", 18.0, { deviceId: "d1" }),
    makeObs("o2", 20.0, { deviceId: "d2" }),
    makeObs("o3", 20.0, { deviceId: "d3" }),
    makeObs("o4", 21.0, { deviceId: "d4" }),
    makeObs("o5", 22.0, { deviceId: "d5" }),
    makeObs("o6", 24.0, { deviceId: "d6" }),
  ];

  const result = aggregateLegFare(leg, obs, { now: NOW });
  assert.equal(result.confidence, "strong");
  assert.equal(result.n_distinct_reporters, 6);
  assert.equal(result.median, 20.0);
  assert.equal(result.low, 20.0);
  assert.equal(result.high, 21.75);
});

test("held outlier is excluded", () => {
  const leg = {
    id: "leg-1",
    fare_basis: "per_person",
    fare_type: "negotiated",
    current_median: 20.0,
  };
  const obs = [
    makeObs("o1", 20.0, { deviceId: "d1" }),
    makeObs("o2", 20.0, { deviceId: "d2" }),
    makeObs("o3", 500.0, { deviceId: "d3" }),
  ];

  const result = aggregateLegFare(leg, obs, { now: NOW });
  assert.deepEqual(result.held_observation_ids, ["o3"]);
  assert.equal(result.median, 20.0);
  assert.equal(result.n_reports, 2);
});

test("real hike sets possible_change", () => {
  const leg = { id: "leg-1", fare_basis: "per_person", fare_type: "negotiated" };
  const obs = [
    makeObs("o1", 20.0, { daysAgo: 60, source: "admin" }),
    makeObs("o2", 20.0, { daysAgo: 70, source: "admin" }),
    makeObs("o3", 20.0, { daysAgo: 80, source: "admin" }),
    makeObs("o4", 25.0, { daysAgo: 2, deviceId: "d1" }),
    makeObs("o5", 25.0, { daysAgo: 3, deviceId: "d2" }),
    makeObs("o6", 26.0, { daysAgo: 4, deviceId: "d3" }),
    makeObs("o7", 25.0, { daysAgo: 5, deviceId: "d4" }),
  ];

  const result = aggregateLegFare(leg, obs, { now: NOW });
  assert.equal(result.possible_change, true);
  assert.equal(result.median, 25.0);
});

test("per_person and per_vehicle observations never mix", () => {
  const leg = { id: "leg-1", fare_basis: "per_person", fare_type: "negotiated" };
  const obs = [
    makeObs("o1", 15.0, { fareBasis: "per_person", deviceId: "d1" }),
    makeObs("o2", 120.0, { fareBasis: "per_vehicle", deviceId: "d2" }),
  ];

  const result = aggregateLegFare(leg, obs, { now: NOW });
  assert.equal(result.n_reports, 1);
  assert.equal(result.median, 15.0);
});

class FakeFareConn {
  constructor() {
    this.legId = "11111111-1111-1111-1111-111111111111";
    this.observations = [
      {
        id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        leg_id: this.legId,
        amount: 20,
        fare_basis: "per_person",
        traveled_at: new Date(Date.now() - 86_400_000),
        source: "community",
        device_id: "dev-1",
        status: "accepted",
        context: { waited_min: 5 },
        weight: 0.3,
      },
      {
        id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
        leg_id: this.legId,
        amount: 22,
        fare_basis: "per_person",
        traveled_at: new Date(Date.now() - 2 * 86_400_000),
        source: "community",
        device_id: "dev-2",
        status: "accepted",
        context: { waited_min: 7 },
        weight: 0.3,
      },
    ];
    this.upserted = {};
  }

  async transaction(fn) {
    return fn(this);
  }

  async query(sql, params = []) {
    const normalized = sql.replace(/\s+/g, " ").trim();
    if (normalized.includes("l.from_stop::text AS from_stop")) {
      return { rows: [] };
    }
    if (normalized.includes("FROM legs l LEFT JOIN leg_fares")) {
      return {
        rows: [
          {
            id: this.legId,
            fare_basis: "per_person",
            fare_type: "negotiated",
            official_fare: null,
            seed_fare_low: 15,
            seed_fare_high: 25,
            current_median: null,
          },
        ],
      };
    }
    if (normalized.includes("FROM fare_observations WHERE status = 'accepted'")) {
      return { rows: this.observations };
    }
    if (normalized.startsWith("INSERT INTO leg_fares")) {
      this.upserted[String(params[0])] = {
        median: params[1],
        low: params[2],
        high: params[3],
        n_reports: params[4],
        n_distinct_reporters: params[5],
        confidence: params[6],
        possible_change: params[7],
        median_wait_min: params[8],
      };
      return { rows: [] };
    }
    return { rows: [] };
  }
}

test("internal recompute requires token and updates leg_fares", async () => {
  const app = createApp(createSettings({ internalJobToken: "secret-job-token" }));
  const conn = new FakeFareConn();
  app.locals.dbOverride = conn;

  await withServer(app, async (baseUrl) => {
    const bad = await jsonFetch(`${baseUrl}/api/v1/internal/recompute`, {
      method: "POST",
      headers: { "X-Internal-Token": "wrong" },
    });
    assert.equal(bad.status, 401);
    assert.equal(bad.json.error.code, "unauthorized");

    const good = await jsonFetch(`${baseUrl}/api/v1/internal/recompute`, {
      method: "POST",
      headers: { "X-Internal-Token": "secret-job-token" },
    });
    assert.equal(good.status, 200);
    assert.equal(good.json.recomputed_legs, 1);
    const row = conn.upserted[conn.legId];
    assert.equal(row.confidence, "early");
    assert.equal(row.median_wait_min, 6.0);
  });
});
