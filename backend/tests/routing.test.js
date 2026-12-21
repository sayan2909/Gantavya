import assert from "node:assert/strict";
import test from "node:test";
import { findJourneys } from "../src/services/routing.js";
import { makeFixtureGraph } from "./helpers.js";

test("parallel legs, walking transfer, and per_vehicle group size", async () => {
  const graph = makeFixtureGraph();
  const journeys = await findJourneys(graph, {
    origin: { stop_id: "stop-a" },
    destination: { stop_id: "stop-d" },
    preference: "cheapest",
    group_size: 3,
    max_transfers: 3,
    avoid_modes: [],
    lang: "en",
  });

  assert.ok(journeys.length >= 3);
  const labels = new Set(journeys.map((j) => j.label).filter(Boolean));
  assert.deepEqual(labels, new Set(["Cheapest", "Fastest", "Best overall"]));

  const cheapest = journeys.find((j) => j.label === "Cheapest");
  assert.equal(cheapest.fare.true_cost, 15.0);
  assert.equal(cheapest.fare.ticket_total, 7.0);
  assert.equal(cheapest.transfers, 1);
  assert.deepEqual(
    cheapest.legs.map((l) => l.mode),
    ["toto", "walk", "city_bus"],
  );
  assert.equal(cheapest.legs[0].wait_minutes, 2);
  assert.equal(cheapest.legs[2].wait_minutes, 3);

  const fastest = journeys.find((j) => j.label === "Fastest");
  assert.equal(fastest.legs[0].mode, "yellow_taxi");
  assert.equal(fastest.fare.true_cost, 120.0);
  assert.equal(fastest.fare.ticket_total, 0.0);
  assert.equal(fastest.fare.low, 110.0);
  assert.equal(fastest.fare.high, 130.0);
});

test("cheapest, fastest, and comfortable give different top results", async () => {
  const graph = makeFixtureGraph();
  const baseReq = {
    origin: { stop_id: "stop-a" },
    destination: { stop_id: "stop-d" },
    group_size: 1,
    max_transfers: 3,
    avoid_modes: [],
    lang: "en",
  };

  const [topCheapest] = await findJourneys(graph, { ...baseReq, preference: "cheapest" });
  const [topFastest] = await findJourneys(graph, { ...baseReq, preference: "fastest" });
  const [topComfortable] = await findJourneys(graph, { ...baseReq, preference: "comfortable" });

  assert.equal(topCheapest.legs[0].mode, "toto");
  assert.equal(topFastest.legs[0].mode, "yellow_taxi");
  assert.equal(topComfortable.legs[0].mode, "metro");
  assert.equal(topComfortable.legs[0].wait_minutes, 6);
});

test("coord snapping adds walk and out of radius returns empty", async () => {
  const graph = makeFixtureGraph();

  const nearJourneys = await findJourneys(graph, {
    origin: { lat: 22.57, lng: 88.3708 },
    destination: { stop_id: "stop-d" },
    preference: "cheapest",
    group_size: 1,
    max_transfers: 3,
    avoid_modes: [],
    lang: "en",
  });
  assert.ok(nearJourneys.length >= 1);
  assert.equal(nearJourneys[0].legs[0].mode, "walk");
  assert.equal(nearJourneys[0].legs[0].leg_id, null);

  const farJourneys = await findJourneys(graph, {
    origin: { lat: 28.6139, lng: 77.209 },
    destination: { stop_id: "stop-d" },
    preference: "cheapest",
    group_size: 1,
    max_transfers: 3,
    avoid_modes: [],
    lang: "en",
  });
  assert.deepEqual(farJourneys, []);
});
