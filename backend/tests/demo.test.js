import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../src/app.js";
import { createSettings } from "../src/core/config.js";
import { clearRateLimits } from "../src/core/ratelimit.js";
import { DemoConnection } from "../src/db/demo.js";
import { jsonFetch, withServer } from "./helpers.js";

test("demo seed data serves autocomplete, search, routes, and admin", async () => {
  clearRateLimits();
  const conn = new DemoConnection();
  const app = createApp(
    createSettings({
      appEnv: "local",
      adminToken: "gantavya-local-admin",
      jwtSecret: "gantavya-local-jwt-secret-key-32-chars",
    }),
  );
  app.locals.dbOverride = conn;

  await withServer(app, async (baseUrl) => {
    const ac = await jsonFetch(`${baseUrl}/api/v1/places/autocomplete?q=sealdah&lang=en`);
    assert.equal(ac.status, 200);
    assert.ok(ac.json.results.length >= 1);
    assert.equal(ac.json.results[0].name, "Sealdah Station");
    const sealdahId = ac.json.results[0].id;

    const acDest = await jsonFetch(`${baseUrl}/api/v1/places/autocomplete?q=sector%20v&lang=en`);
    assert.equal(acDest.status, 200);
    const sectorId = acDest.json.results[0].id;

    const search = await jsonFetch(`${baseUrl}/api/v1/journeys/search`, {
      method: "POST",
      json: {
        origin: { stop_id: sealdahId },
        destination: { stop_id: sectorId },
        preference: "cheapest",
        group_size: 1,
        lang: "en",
      },
    });
    assert.equal(search.status, 200);
    assert.ok(search.json.journeys.length >= 2);

    const routePage = await jsonFetch(`${baseUrl}/api/v1/route-pages/howrah-to-esplanade`);
    assert.equal(routePage.status, 200);
    assert.ok(routePage.json.journeys.length >= 1);

    const hubs = await jsonFetch(`${baseUrl}/api/v1/hubs`);
    assert.equal(hubs.status, 200);
    assert.ok(hubs.json.hubs.length >= 3);

    const cov = await jsonFetch(`${baseUrl}/api/v1/coverage`);
    assert.equal(cov.status, 200);
    assert.ok(cov.json.stops_count >= 16);

    const queue = await jsonFetch(`${baseUrl}/api/v1/admin/queue`, {
      headers: { "X-Admin-Token": "gantavya-local-admin" },
    });
    assert.equal(queue.status, 200);

    const gpsSearch = await jsonFetch(`${baseUrl}/api/v1/journeys/search`, {
      method: "POST",
      json: {
        origin: { lat: 22.5701, lng: 88.3709 },
        destination: { stop_id: sectorId },
        preference: "cheapest",
        group_size: 1,
        lang: "en",
      },
    });
    assert.equal(gpsSearch.status, 200);
    assert.ok(gpsSearch.json.journeys.length >= 1);

    const rev = await jsonFetch(`${baseUrl}/api/v1/places/reverse?lat=22.5697&lng=88.3704&lang=en`);
    assert.equal(rev.status, 200);
    assert.equal(rev.json.name, "Sealdah Station");

    const bhSearch = await jsonFetch(`${baseUrl}/api/v1/journeys/search`, {
      method: "POST",
      json: {
        origin: { lat: 23.0569819, lng: 88.781352 },
        destination: { lat: 22.8400629, lng: 88.6630678 },
        preference: "cheapest",
        group_size: 1,
        lang: "en",
      },
    });
    assert.equal(bhSearch.status, 200);
    const bhModes = bhSearch.json.journeys.map((j) => j.legs.map((l) => l.mode));
    assert.ok(bhModes.some((modes) => modes.includes("local_train")));

    const hsSearch = await jsonFetch(`${baseUrl}/api/v1/journeys/search`, {
      method: "POST",
      json: {
        origin: { lat: 22.8400629, lng: 88.6630678 },
        destination: { stop_id: sealdahId },
        preference: "cheapest",
        group_size: 1,
        lang: "en",
      },
    });
    assert.equal(hsSearch.status, 200);
    const hsModes = hsSearch.json.journeys.map((j) => j.legs.map((l) => l.mode));
    assert.ok(hsModes.some((modes) => modes.includes("local_train")));
  });
});
