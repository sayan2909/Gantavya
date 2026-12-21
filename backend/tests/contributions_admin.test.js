import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../src/app.js";
import { createSettings } from "../src/core/config.js";
import { clearRateLimits } from "../src/core/ratelimit.js";
import { jsonFetch, withServer } from "./helpers.js";

class FakeContributionConn {
  constructor() {
    this.stopA = "11111111-1111-1111-1111-111111111111";
    this.stopB = "22222222-2222-2222-2222-222222222222";
    this.legId = "33333333-3333-3333-3333-333333333333";
    this.stops = new Map([
      [
        this.stopA,
        {
          id: this.stopA,
          name: "Sealdah",
          name_bn: "শিয়ালদহ",
          aliases: ["Sealdaha"],
          type: "station",
          lat: 22.5697,
          lng: 88.3704,
          landmark_hint: "Main gate",
          landmark_hint_bn: null,
          photo_urls: [],
          region_code: "WB",
          status: "verified",
        },
      ],
      [
        this.stopB,
        {
          id: this.stopB,
          name: "Esplanade",
          name_bn: "এসপ্ল্যানেড",
          aliases: [],
          type: "metro_station",
          lat: 22.5649,
          lng: 88.3518,
          landmark_hint: "Gate 2",
          landmark_hint_bn: null,
          photo_urls: [],
          region_code: "WB",
          status: "verified",
        },
      ],
    ]);
    this.legs = new Map([
      [
        this.legId,
        {
          id: this.legId,
          from_stop: this.stopA,
          to_stop: this.stopB,
          mode: "toto",
          operator: null,
          vehicle_type: "toto",
          fare_basis: "per_person",
          fare_type: "negotiated",
          official_fare: null,
          seed_fare_low: 10.0,
          seed_fare_high: 20.0,
          typical_minutes: 15,
          distance_km: 2.0,
          reliability: 0.8,
          directions: [],
          notes: null,
          status: "verified",
          last_verified_at: null,
          current_median: 15.0,
        },
      ],
    ]);
    this.fareObservations = [];
    this.legFares = new Map();
    this.reports = [];
    this.tripFeedback = [];
    this.sharedJourneys = new Map();
    this.auditLog = [];
  }

  async transaction(fn) {
    return fn(this);
  }

  async query(sql, params = []) {
    const normalized = sql.replace(/\s+/g, " ").trim();

    if (normalized.includes("FROM legs l LEFT JOIN leg_fares lf ON lf.leg_id = l.id WHERE l.id = $1")) {
      const leg = this.legs.get(String(params[0]));
      return { rows: leg ? [leg] : [] };
    }

    if (normalized.includes("FROM legs l LEFT JOIN leg_fares lf ON lf.leg_id = l.id WHERE l.id = ANY")) {
      const lids = new Set(params[0].map(String));
      return {
        rows: Array.from(this.legs.entries())
          .filter(([lid]) => lids.has(lid))
          .map(([, leg]) => leg),
      };
    }

    if (
      normalized.includes("FROM fare_observations WHERE leg_id = $1") &&
      normalized.includes("AND device_id = $2")
    ) {
      const lid = String(params[0]);
      const dev = String(params[1]);
      const matches = this.fareObservations.filter((o) => o.leg_id === lid && o.device_id === dev);
      return { rows: matches.slice(0, 1) };
    }

    if (normalized.startsWith("INSERT INTO fare_observations")) {
      const obsId = `aaaa0000-0000-0000-0000-${String(this.fareObservations.length + 1).padStart(12, "0")}`;
      this.fareObservations.push({
        id: obsId,
        leg_id: String(params[0]),
        amount: Number(params[1]),
        fare_basis: String(params[2]),
        vehicle_type: params[3],
        time_band: params[4],
        traveled_at: params[5],
        source: "community",
        device_id: params[6],
        weight: Number(params[7]),
        status: String(params[8]),
        context: {},
        created_at: new Date(),
      });
      return { rows: [] };
    }

    if (normalized.startsWith("INSERT INTO trip_feedback")) {
      const fid = `bbbb0000-0000-0000-0000-${String(this.tripFeedback.length + 1).padStart(12, "0")}`;
      this.tripFeedback.push({ id: fid, device_id: params[7] });
      return { rows: [{ id: fid }] };
    }

    if (normalized.startsWith("INSERT INTO reports")) {
      const rid = `cccc0000-0000-0000-0000-${String(this.reports.length + 1).padStart(12, "0")}`;
      this.reports.push({
        id: rid,
        kind: params[0],
        target_type: params[1],
        target_id: params[2] ? String(params[2]) : null,
        note: params[3],
        device_id: params[4],
        status: "open",
        created_at: new Date(),
      });
      return { rows: [{ id: rid }] };
    }

    if (normalized.includes("SELECT 1 FROM shared_journeys WHERE code = $1")) {
      return { rows: this.sharedJourneys.has(String(params[0])) ? [{ 1: 1 }] : [] };
    }

    if (normalized.startsWith("INSERT INTO shared_journeys")) {
      this.sharedJourneys.set(String(params[0]), {
        code: String(params[0]),
        journey_snapshot: { sample: true },
        created_at: new Date(),
      });
      return { rows: [] };
    }

    if (normalized.includes("FROM shared_journeys WHERE code = $1")) {
      const row = this.sharedJourneys.get(String(params[0]));
      return { rows: row ? [row] : [] };
    }

    if (normalized.includes("FROM route_pages rp")) {
      const rpRow = {
        slug: "sealdah-to-esplanade",
        from_stop: this.stopA,
        to_stop: this.stopB,
        from_name: "Sealdah",
        from_name_bn: "শিয়ালদহ",
        to_name: "Esplanade",
        to_name_bn: "এসপ্ল্যানেড",
        title: "Sealdah to Esplanade",
        title_bn: null,
        intro: "Direct toto corridor",
        intro_bn: null,
      };
      if (normalized.includes("WHERE rp.slug = $1")) {
        return { rows: String(params[0]) === rpRow.slug ? [rpRow] : [] };
      }
      return { rows: [rpRow] };
    }

    if (normalized.includes("FROM fare_observations fo JOIN legs l")) {
      const held = this.fareObservations
        .filter((o) => o.status === "held")
        .map((o) => ({ ...o, from_name: "Sealdah", to_name: "Esplanade", mode: "toto" }));
      return { rows: held };
    }

    if (normalized.includes("FROM reports WHERE status = 'open'")) {
      return { rows: this.reports.filter((r) => r.status === "open") };
    }

    if (
      normalized.includes(
        "SELECT id::text AS id, leg_id::text AS leg_id, amount, status FROM fare_observations",
      )
    ) {
      const row = this.fareObservations.find((o) => o.id === String(params[0]));
      return { rows: row ? [row] : [] };
    }

    if (normalized.startsWith("UPDATE fare_observations SET status = $1")) {
      const newStatus = String(params[0]);
      const fid = String(params[1]);
      for (const o of this.fareObservations) {
        if (o.id === fid) o.status = newStatus;
      }
      return { rows: [] };
    }

    if (normalized.includes("FROM fare_observations WHERE leg_id = ANY")) {
      const lids = new Set(params[0].map(String));
      return {
        rows: this.fareObservations.filter((o) => lids.has(o.leg_id) && o.status === "accepted"),
      };
    }

    if (normalized.startsWith("INSERT INTO leg_fares")) {
      this.legFares.set(String(params[0]), {
        median: params[1],
        confidence: params[6],
        n_reports: params[4],
      });
      return { rows: [] };
    }

    if (normalized.includes("SELECT id::text AS id, kind, status FROM reports")) {
      const row = this.reports.find((r) => r.id === String(params[0]));
      return { rows: row ? [row] : [] };
    }

    if (normalized.startsWith("UPDATE reports SET status = $1")) {
      const newStatus = String(params[0]);
      const rid = String(params[1]);
      for (const r of this.reports) {
        if (r.id === rid) r.status = newStatus;
      }
      return { rows: [] };
    }

    if (normalized.includes("FROM stops WHERE id = $1")) {
      const row = this.stops.get(String(params[0]));
      return { rows: row ? [row] : [] };
    }

    if (normalized.startsWith("UPDATE stops SET")) {
      const sid = String(params[params.length - 1]);
      if (this.stops.has(sid)) {
        this.stops.get(sid).landmark_hint = String(params[0]);
      }
      return { rows: [] };
    }

    if (normalized.startsWith("INSERT INTO audit_log")) {
      this.auditLog.push({ actor: params[0], action: params[1], target_type: params[2] });
      return { rows: [] };
    }

    if (normalized.includes("FROM stops WHERE status = 'verified'")) {
      return { rows: Array.from(this.stops.values()) };
    }

    if (normalized.includes("l.from_stop::text AS from_stop")) {
      return { rows: Array.from(this.legs.values()) };
    }

    if (normalized.includes("FROM transfers")) {
      return { rows: [] };
    }

    return { rows: [] };
  }
}

function makeContribApp() {
  clearRateLimits();
  const app = createApp(createSettings({ adminToken: "admin-secret" }));
  const conn = new FakeContributionConn();
  app.locals.dbOverride = conn;
  app.locals.useDbSnapping = false;
  return { app, conn };
}

test("duplicate and honeypot rejected quietly and outlier held", async () => {
  const { app, conn } = makeContribApp();
  await withServer(app, async (baseUrl) => {
    const hpResp = await jsonFetch(`${baseUrl}/api/v1/fares`, {
      method: "POST",
      headers: { "X-Device-Id": "dev-hp" },
      json: {
        leg_id: conn.legId,
        amount: 16,
        fare_basis: "per_person",
        hp: "spam-bot",
      },
    });
    assert.equal(hpResp.status, 200);
    assert.deepEqual(hpResp.json, { ok: true, id: null });
    assert.equal(conn.fareObservations.length, 0);

    const okResp = await jsonFetch(`${baseUrl}/api/v1/fares`, {
      method: "POST",
      headers: { "X-Device-Id": "dev-1" },
      json: { leg_id: conn.legId, amount: 16, fare_basis: "per_person" },
    });
    assert.equal(okResp.status, 200);
    assert.equal(conn.fareObservations.length, 1);
    assert.equal(conn.fareObservations[0].status, "accepted");

    const dupResp = await jsonFetch(`${baseUrl}/api/v1/fares`, {
      method: "POST",
      headers: { "X-Device-Id": "dev-1" },
      json: { leg_id: conn.legId, amount: 18, fare_basis: "per_person" },
    });
    assert.equal(dupResp.status, 200);
    assert.equal(dupResp.json.ok, true);
    assert.equal(conn.fareObservations.length, 1);

    const outResp = await jsonFetch(`${baseUrl}/api/v1/fares`, {
      method: "POST",
      headers: { "X-Device-Id": "dev-2" },
      json: { leg_id: conn.legId, amount: 200, fare_basis: "per_person" },
    });
    assert.equal(outResp.status, 200);
    assert.equal(outResp.json.ok, true);
    assert.equal(conn.fareObservations.length, 2);
    assert.equal(conn.fareObservations[1].status, "held");
  });
});

test("admin auth, moderation, recompute, and audit log", async () => {
  const { app, conn } = makeContribApp();
  await withServer(app, async (baseUrl) => {
    const unauth = await jsonFetch(`${baseUrl}/api/v1/admin/queue`, {
      headers: { "X-Admin-Token": "wrong-token" },
    });
    assert.equal(unauth.status, 401);
    assert.equal(unauth.json.error.code, "unauthorized");

    await jsonFetch(`${baseUrl}/api/v1/fares`, {
      method: "POST",
      headers: { "X-Device-Id": "dev-outlier" },
      json: { leg_id: conn.legId, amount: 200, fare_basis: "per_person" },
    });
    const rep = await jsonFetch(`${baseUrl}/api/v1/reports`, {
      method: "POST",
      headers: { "X-Device-Id": "dev-rep" },
      json: { kind: "missing_stop", note: "Add Shyambazar five-point" },
    });
    assert.equal(rep.status, 200);

    const queue = await jsonFetch(`${baseUrl}/api/v1/admin/queue`, {
      headers: { "X-Admin-Token": "admin-secret" },
    });
    assert.equal(queue.status, 200);
    assert.equal(queue.json.held_fares.length, 1);
    assert.equal(queue.json.open_reports.length, 1);

    const fareId = queue.json.held_fares[0].id;
    const accept = await jsonFetch(`${baseUrl}/api/v1/admin/fares/${fareId}/accept`, {
      method: "POST",
      headers: { "X-Admin-Token": "admin-secret" },
    });
    assert.equal(accept.status, 200);
    assert.equal(conn.fareObservations[0].status, "accepted");
    assert.ok(conn.legFares.has(conn.legId));

    const reportId = queue.json.open_reports[0].id;
    const resolved = await jsonFetch(`${baseUrl}/api/v1/admin/reports/${reportId}/resolve`, {
      method: "POST",
      headers: { "X-Admin-Token": "admin-secret" },
    });
    assert.equal(resolved.status, 200);

    const patched = await jsonFetch(`${baseUrl}/api/v1/admin/stops/${conn.stopA}`, {
      method: "PATCH",
      headers: { "X-Admin-Token": "admin-secret" },
      json: { landmark_hint: "Opposite flyover pillar 4" },
    });
    assert.equal(patched.status, 200);
    assert.deepEqual(
      conn.auditLog.map((e) => e.action),
      ["fare_accepted", "report_resolve", "stop_patch"],
    );

    const tpl = await jsonFetch(`${baseUrl}/api/v1/admin/import/template/stops`, {
      headers: { "X-Admin-Token": "admin-secret" },
    });
    assert.equal(tpl.status, 200);
    assert.ok(tpl.text.startsWith("name,name_bn,aliases,type,lat,lng"));
  });
});

test("share codes and route pages", async () => {
  const { app } = makeContribApp();
  await withServer(app, async (baseUrl) => {
    const shareResp = await jsonFetch(`${baseUrl}/api/v1/journeys/share`, {
      method: "POST",
      json: { journey_snapshot: { id: "j-1", total_minutes: 15 } },
    });
    assert.equal(shareResp.status, 200);
    const code = shareResp.json.code;
    assert.equal(code.length, 8);

    const getShare = await jsonFetch(`${baseUrl}/api/v1/s/${code}`);
    assert.equal(getShare.status, 200);
    assert.equal(getShare.json.code, code);

    const rpList = await jsonFetch(`${baseUrl}/api/v1/route-pages`);
    assert.equal(rpList.status, 200);
    assert.equal(rpList.json.route_pages[0].slug, "sealdah-to-esplanade");

    const rpDetail = await jsonFetch(`${baseUrl}/api/v1/route-pages/sealdah-to-esplanade`);
    assert.equal(rpDetail.status, 200);
    assert.equal(rpDetail.json.journeys.length, 1);
  });
});
