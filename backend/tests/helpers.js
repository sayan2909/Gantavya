import http from "node:http";
import { buildGraphFromData } from "../src/services/routing.js";

/**
 * Start an Express app on an ephemeral localhost port, run fn(baseUrl), and close cleanly.
 * @param {import("express").Express} app
 * @param {(baseUrl: string) => Promise<void>} fn
 */
export async function withServer(app, fn) {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
}

export async function jsonFetch(url, { method = "GET", headers = {}, json = undefined } = {}) {
  const reqHeaders = { ...headers };
  let body;
  if (json !== undefined) {
    reqHeaders["Content-Type"] = "application/json";
    body = JSON.stringify(json);
  }
  const resp = await fetch(url, { method, headers: reqHeaders, body });
  const text = await resp.text();
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }
  return { status: resp.status, headers: resp.headers, json: parsed, text };
}

export function makeFixtureGraph() {
  const stops = [
    {
      id: "stop-a",
      name: "Sealdah",
      name_bn: "শিয়ালদহ",
      lat: 22.5697,
      lng: 88.3704,
      landmark_hint: "Main gate",
      landmark_hint_bn: "প্রধান গেট",
      photo_urls: ["https://example.com/sealdah.jpg"],
      region_code: "WB",
    },
    {
      id: "stop-b",
      name: "Esplanade",
      name_bn: "এসপ্ল্যানেড",
      lat: 22.5649,
      lng: 88.3518,
      landmark_hint: "Metro gate 2",
      landmark_hint_bn: "মেট্রো গেট ২",
      photo_urls: [],
      region_code: "WB",
    },
    {
      id: "stop-c",
      name: "Esplanade Bus Stand",
      name_bn: "এসপ্ল্যানেড বাস স্ট্যান্ড",
      lat: 22.5655,
      lng: 88.3524,
      landmark_hint: "Near tram depot",
      landmark_hint_bn: "ট্রাম ডিপোর কাছে",
      photo_urls: [],
      region_code: "WB",
    },
    {
      id: "stop-d",
      name: "Howrah",
      name_bn: "হাওড়া",
      lat: 22.5839,
      lng: 88.3426,
      landmark_hint: "Old complex",
      landmark_hint_bn: "পুরনো কমপ্লেক্স",
      photo_urls: [],
      region_code: "WB",
    },
  ];

  const legs = [
    {
      id: "leg-toto-ab",
      from_stop: "stop-a",
      to_stop: "stop-b",
      mode: "toto",
      fare_basis: "per_person",
      fare_type: "negotiated",
      official_fare: null,
      seed_fare_low: 8,
      seed_fare_high: 12,
      typical_minutes: 7,
      reliability: 0.85,
      directions: [{ en: "Board toto outside gate", bn: "গেটের বাইরে টোটো ধরুন" }],
      lf_median: 8.0,
      lf_low: 8.0,
      lf_high: 12.0,
      lf_n_reports: 4,
      lf_confidence: "good",
      lf_possible_change: false,
      lf_median_wait_min: 2.0,
      ls_schedule_type: "fills_up",
      ls_params: {},
    },
    {
      id: "leg-auto-ab",
      from_stop: "stop-a",
      to_stop: "stop-b",
      mode: "auto",
      fare_basis: "per_vehicle",
      fare_type: "negotiated",
      official_fare: null,
      seed_fare_low: 90,
      seed_fare_high: 120,
      typical_minutes: 14,
      reliability: 0.65,
      directions: [{ en: "Reserve auto", bn: "অটো রিজার্ভ করুন" }],
      lf_median: 90.0,
      lf_low: 75.0,
      lf_high: 105.0,
      lf_n_reports: 3,
      lf_confidence: "good",
      lf_possible_change: false,
      lf_median_wait_min: null,
      ls_schedule_type: "on_demand",
      ls_params: {},
    },
    {
      id: "leg-bus-cd",
      from_stop: "stop-c",
      to_stop: "stop-d",
      mode: "city_bus",
      fare_basis: "per_person",
      fare_type: "tariff_card",
      official_fare: 7.0,
      seed_fare_low: null,
      seed_fare_high: null,
      typical_minutes: 6,
      reliability: 0.94,
      directions: [{ en: "Take S12 bus", bn: "এস১২ বাস ধরুন" }],
      lf_median: null,
      lf_low: null,
      lf_high: null,
      lf_n_reports: 0,
      lf_confidence: null,
      lf_possible_change: false,
      lf_median_wait_min: null,
      ls_schedule_type: "frequency",
      ls_params: { interval_min: 6 },
    },
    {
      id: "leg-metro-ad",
      from_stop: "stop-a",
      to_stop: "stop-d",
      mode: "metro",
      fare_basis: "per_person",
      fare_type: "fixed",
      official_fare: 95.0,
      seed_fare_low: null,
      seed_fare_high: null,
      typical_minutes: 16,
      reliability: 0.98,
      directions: [{ en: "Take Green Line metro", bn: "গ্রিন লাইন মেট্রো ধরুন" }],
      lf_median: null,
      lf_low: null,
      lf_high: null,
      lf_n_reports: 0,
      lf_confidence: null,
      lf_possible_change: false,
      lf_median_wait_min: null,
      ls_schedule_type: null,
      ls_params: {},
    },
    {
      id: "leg-taxi-ad",
      from_stop: "stop-a",
      to_stop: "stop-d",
      mode: "yellow_taxi",
      fare_basis: "per_vehicle",
      fare_type: "metered",
      official_fare: null,
      seed_fare_low: 330,
      seed_fare_high: 390,
      typical_minutes: 12,
      reliability: 0.7,
      directions: [{ en: "Board taxi", bn: "ট্যাক্সি নিন" }],
      lf_median: 360.0,
      lf_low: 330.0,
      lf_high: 390.0,
      lf_n_reports: 6,
      lf_confidence: "strong",
      lf_possible_change: false,
      lf_median_wait_min: null,
      ls_schedule_type: "on_demand",
      ls_params: {},
    },
  ];

  const transfers = [
    {
      from_stop: "stop-b",
      to_stop: "stop-c",
      walk_minutes: 2,
      step_free: true,
      directions: [{ en: "Walk 150m to bus stand", bn: "১৫০ মিটার হাঁটুন" }],
    },
  ];

  return buildGraphFromData(stops, legs, transfers);
}
