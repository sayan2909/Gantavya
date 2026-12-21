import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../src/app.js";
import { createSettings } from "../src/core/config.js";
import { clearRateLimits } from "../src/core/ratelimit.js";
import { BASELINE_NOTICE } from "../src/services/baseline.js";
import {
  buildBookingLinks,
  googleMapsTransitLink,
  uberDeepLink,
} from "../src/services/deeplinks.js";
import { jsonFetch, makeFixtureGraph, withServer } from "./helpers.js";

class FakeBaselineConn {
  constructor(withRates = true) {
    this.withRates = withRates;
  }

  async query(sql) {
    const normalized = sql.replace(/\s+/g, " ").trim();
    if (normalized.includes("FROM state_rates")) {
      if (!this.withRates) return { rows: [] };
      return {
        rows: [
          { region_code: "IN", mode: "auto", base: 25, per_km: 12, min_fare: 30 },
          { region_code: "IN", mode: "bike_taxi", base: 15, per_km: 7, min_fare: 20 },
          { region_code: "IN", mode: "yellow_taxi", base: 30, per_km: 16, min_fare: 40 },
          { region_code: "IN", mode: "app_cab", base: 40, per_km: 15, min_fare: 60 },
        ],
      };
    }
    return { rows: [] };
  }
}

function buildSearchApp({ withRates = true } = {}) {
  clearRateLimits();
  const app = createApp(createSettings());
  const conn = new FakeBaselineConn(withRates);
  app.locals.dbOverride = conn;
  app.locals.transportGraph = makeFixtureGraph();
  app.locals.useDbSnapping = false;
  return { app, conn };
}

test("three preferences return different top results and snapshot", async () => {
  const { app } = buildSearchApp();
  await withServer(app, async (baseUrl) => {
    const cheapestResp = await jsonFetch(`${baseUrl}/api/v1/journeys/search`, {
      method: "POST",
      headers: { "X-Device-Id": "dev-1" },
      json: {
        origin: { stop_id: "stop-a" },
        destination: { stop_id: "stop-d" },
        preference: "cheapest",
        group_size: 1,
        lang: "en",
      },
    });
    const fastestResp = await jsonFetch(`${baseUrl}/api/v1/journeys/search`, {
      method: "POST",
      headers: { "X-Device-Id": "dev-1" },
      json: {
        origin: { stop_id: "stop-a" },
        destination: { stop_id: "stop-d" },
        preference: "fastest",
        group_size: 1,
        lang: "en",
      },
    });
    const comfortableResp = await jsonFetch(`${baseUrl}/api/v1/journeys/search`, {
      method: "POST",
      headers: { "X-Device-Id": "dev-1" },
      json: {
        origin: { stop_id: "stop-a" },
        destination: { stop_id: "stop-d" },
        preference: "comfortable",
        group_size: 1,
        lang: "en",
      },
    });

    assert.equal(cheapestResp.status, 200);
    assert.equal(fastestResp.status, 200);
    assert.equal(comfortableResp.status, 200);

    assert.equal(cheapestResp.json.journeys[0].legs[0].mode, "toto");
    assert.equal(fastestResp.json.journeys[0].legs[0].mode, "yellow_taxi");
    assert.equal(comfortableResp.json.journeys[0].legs[0].mode, "metro");

    const firstLeg = comfortableResp.json.journeys[0].legs[0];
    assert.ok("from" in firstLeg && "to" in firstLeg);
    const linkKinds = new Set(comfortableResp.json.journeys[0].booking_links.map((l) => l.kind));
    for (const reqKind of ["uber", "ola", "rapido", "google_maps"]) {
      assert.ok(linkKinds.has(reqKind));
    }

    const searchId = cheapestResp.json.search_id;
    const journeyId = cheapestResp.json.journeys[0].id;
    const snapResp = await jsonFetch(`${baseUrl}/api/v1/journeys/${searchId}/${journeyId}`);
    assert.equal(snapResp.status, 200);
    assert.equal(snapResp.json.id, journeyId);

    const missResp = await jsonFetch(`${baseUrl}/api/v1/journeys/${searchId}/missing-id`);
    assert.equal(missResp.status, 404);
    assert.equal(missResp.json.error.code, "not_found");
  });
});

test("no nearby stops returns tier 2 baseline with notice", async () => {
  const { app } = buildSearchApp({ withRates: true });
  await withServer(app, async (baseUrl) => {
    const resp = await jsonFetch(`${baseUrl}/api/v1/journeys/search`, {
      method: "POST",
      json: {
        origin: { lat: 28.6139, lng: 77.209 },
        destination: { lat: 27.1767, lng: 78.0081 },
        preference: "cheapest",
        group_size: 1,
        lang: "en",
      },
    });
    assert.equal(resp.status, 200);
    assert.equal(resp.json.notice, BASELINE_NOTICE);
    assert.equal(resp.json.journeys.length, 1);
    const j = resp.json.journeys[0];
    assert.equal(j.tier, 2);
    assert.equal(j.fare.confidence, "unverified");
    assert.deepEqual(
      j.legs.map((l) => l.mode),
      ["auto", "bike_taxi", "yellow_taxi", "app_cab"],
    );
    const linkKinds = new Set(j.booking_links.map((l) => l.kind));
    for (const k of ["uber", "ola", "rapido", "irctc", "redbus"]) {
      assert.ok(linkKinds.has(k));
    }
  });
});

test("baseline returns tier 3 when no rates exist", async () => {
  const { app } = buildSearchApp({ withRates: false });
  await withServer(app, async (baseUrl) => {
    const resp = await jsonFetch(`${baseUrl}/api/v1/journeys/search`, {
      method: "POST",
      json: {
        origin: { lat: 28.6139, lng: 77.209 },
        destination: { lat: 28.5355, lng: 77.391 },
        preference: "fastest",
        group_size: 1,
        lang: "en",
      },
    });
    assert.equal(resp.status, 200);
    const j = resp.json.journeys[0];
    assert.equal(j.tier, 3);
    assert.equal(j.fare.true_cost, null);
  });
});

test("per_vehicle fares divide by group size and search caches", async () => {
  const { app } = buildSearchApp();
  await withServer(app, async (baseUrl) => {
    const respOne = await jsonFetch(`${baseUrl}/api/v1/journeys/search`, {
      method: "POST",
      json: {
        origin: { stop_id: "stop-a" },
        destination: { stop_id: "stop-d" },
        preference: "fastest",
        group_size: 1,
        lang: "en",
      },
    });
    const respThree = await jsonFetch(`${baseUrl}/api/v1/journeys/search`, {
      method: "POST",
      json: {
        origin: { stop_id: "stop-a" },
        destination: { stop_id: "stop-d" },
        preference: "fastest",
        group_size: 3,
        lang: "en",
      },
    });
    const respThreeCached = await jsonFetch(`${baseUrl}/api/v1/journeys/search`, {
      method: "POST",
      json: {
        origin: { stop_id: "stop-a" },
        destination: { stop_id: "stop-d" },
        preference: "fastest",
        group_size: 3,
        lang: "en",
      },
    });

    assert.equal(respOne.json.journeys[0].fare.true_cost, 360.0);
    assert.equal(respThree.json.journeys[0].fare.true_cost, 120.0);
    assert.equal(respThreeCached.json.search_id, respThree.json.search_id);
  });
});

test("deeplink URLs", () => {
  const uber = uberDeepLink(22.57, 88.37, 22.58, 88.34);
  assert.ok(uber.startsWith("https://m.uber.com/ul/?action=setPickup"));
  assert.ok(uber.includes("pickup[latitude]=22.570000"));

  const gm = googleMapsTransitLink(22.57, 88.37, 22.58, 88.34);
  assert.ok(gm.includes("travelmode=transit"));

  const links = buildBookingLinks(22.57, 88.37, 24.0, 88.0, {
    modes: ["train"],
    distanceKm: 120.0,
  });
  assert.deepEqual(
    new Set(links.map((l) => l.kind)),
    new Set(["uber", "ola", "rapido", "google_maps", "irctc", "redbus"]),
  );
});
