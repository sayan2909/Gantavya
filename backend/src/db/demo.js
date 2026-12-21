import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { aggregateLegFare } from "../services/fares.js";
import {
  buildSearchText,
  FareCsvRowSchema,
  LegCsvRowSchema,
  pairDirections,
  parseCsvRecords,
  RoutePageCsvRowSchema,
  StopCsvRowSchema,
} from "../services/imports.js";
import { haversineM } from "../services/routing.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_SEED_DIR = path.resolve(__dirname, "..", "..", "db", "seed");

const DNS_NAMESPACE = "6ba7b810-9dad-11d1-80b4-00c04fd430c8";

function uuidv5(name, namespaceUuid = DNS_NAMESPACE) {
  const nsBytes = Buffer.from(namespaceUuid.replaceAll("-", ""), "hex");
  const nameBytes = Buffer.from(name, "utf8");
  const hash = crypto.createHash("sha1").update(nsBytes).update(nameBytes).digest();
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function detUuid(key) {
  return uuidv5(`gantavya.demo.${key}`);
}

/**
 * Simple Gestalt-style character bigram/LCS similarity matching Python SequenceMatcher ratio.
 */
function tokenSimilarity(a, b) {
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

export class DemoConnection {
  constructor(seedDir = DEFAULT_SEED_DIR) {
    this.stops = new Map();
    this.stopsByName = new Map();
    this.legs = new Map();
    this.legSchedules = new Map();
    this.fareObservations = [];
    this.legFares = new Map();
    this.transfers = [];
    this.routePages = new Map();
    this.sharedJourneys = new Map();
    this.tripFeedback = [];
    this.reports = [];
    this.auditLog = [];
    this.users = new Map();
    this.emailOtps = [];
    this.refreshTokens = [];
    this.savedTrips = [];
    this.stateRates = [
      { region_code: "IN", mode: "auto", base: 25.0, per_km: 12.0, min_fare: 30.0 },
      { region_code: "IN", mode: "bike_taxi", base: 15.0, per_km: 7.0, min_fare: 20.0 },
      { region_code: "IN", mode: "yellow_taxi", base: 30.0, per_km: 16.0, min_fare: 40.0 },
      { region_code: "IN", mode: "app_cab", base: 40.0, per_km: 15.0, min_fare: 60.0 },
      { region_code: "WB", mode: "auto", base: 15.0, per_km: 10.0, min_fare: 15.0 },
      { region_code: "WB", mode: "bike_taxi", base: 15.0, per_km: 7.0, min_fare: 20.0 },
      { region_code: "WB", mode: "yellow_taxi", base: 30.0, per_km: 15.0, min_fare: 30.0 },
      { region_code: "WB", mode: "app_cab", base: 45.0, per_km: 16.0, min_fare: 70.0 },
    ];
    this._loadSeed(seedDir);
  }

  async transaction(fn) {
    return fn(this);
  }

  _loadSeed(seedDir) {
    if (!fs.existsSync(seedDir)) return;

    const stopsPath = path.join(seedDir, "stops.csv");
    if (fs.existsSync(stopsPath)) {
      const rows = parseCsvRecords(fs.readFileSync(stopsPath, "utf8"));
      for (const raw of rows) {
        const row = StopCsvRowSchema.parse(raw);
        const sid = detUuid(`stop:${row.zone}:${row.name.toLowerCase()}`);
        this.stops.set(sid, {
          id: sid,
          name: row.name,
          name_bn: row.name_bn,
          aliases: row.aliases,
          search_text: buildSearchText(row.name, row.name_bn, row.aliases),
          type: row.type,
          lat: row.lat,
          lng: row.lng,
          landmark_hint: row.landmark_hint,
          landmark_hint_bn: row.landmark_hint_bn,
          photo_urls: row.photo_urls,
          zone: row.zone,
          region_code: row.region_code,
          status: "verified",
          created_by: null,
          last_verified_at: row.last_verified_at || new Date(),
        });
        this.stopsByName.set(row.name.toLowerCase(), sid);
      }
    }

    const legsPath = path.join(seedDir, "legs.csv");
    if (fs.existsSync(legsPath)) {
      const rows = parseCsvRecords(fs.readFileSync(legsPath, "utf8"));
      for (const raw of rows) {
        const row = LegCsvRowSchema.parse(raw);
        const fromId = this.stopsByName.get(row.from_name.toLowerCase());
        const toId = this.stopsByName.get(row.to_name.toLowerCase());
        if (!fromId || !toId) continue;
        const directions = pairDirections(row.directions_en, row.directions_bn);
        this._addSeedLeg(fromId, toId, row, directions);
        if (row.reverse) {
          this._addSeedLeg(toId, fromId, row, []);
        }
      }
    }

    const faresPath = path.join(seedDir, "fares.csv");
    if (fs.existsSync(faresPath)) {
      const rows = parseCsvRecords(fs.readFileSync(faresPath, "utf8"));
      rows.forEach((raw, idx) => {
        const row = FareCsvRowSchema.parse(raw);
        const fromId = this.stopsByName.get(row.from_name.toLowerCase());
        const toId = this.stopsByName.get(row.to_name.toLowerCase());
        if (!fromId || !toId) return;
        let leg = null;
        for (const lg of this.legs.values()) {
          if (lg.from_stop === fromId && lg.to_stop === toId && lg.mode === row.mode) {
            leg = lg;
            break;
          }
        }
        if (!leg) return;
        this.fareObservations.push({
          id: detUuid(`fare:${idx + 1}`),
          leg_id: leg.id,
          amount: row.amount,
          fare_basis: row.fare_basis,
          vehicle_type: row.vehicle_type,
          time_band: row.time_band,
          traveled_at: row.traveled_at,
          source: "community",
          device_id: `seed-dev-${idx + 1}`,
          weight: 0.3,
          status: "accepted",
          context: row.waited_min !== null ? { waited_min: row.waited_min } : {},
          user_id: null,
          created_at: row.traveled_at,
        });
      });
    }

    const rpPath = path.join(seedDir, "route_pages.csv");
    if (fs.existsSync(rpPath)) {
      const rows = parseCsvRecords(fs.readFileSync(rpPath, "utf8"));
      for (const raw of rows) {
        const row = RoutePageCsvRowSchema.parse(raw);
        const fromId = this.stopsByName.get(row.from_name.toLowerCase());
        const toId = this.stopsByName.get(row.to_name.toLowerCase());
        if (!fromId || !toId) continue;
        this.routePages.set(row.slug, {
          slug: row.slug,
          from_stop: fromId,
          to_stop: toId,
          title: row.title,
          title_bn: row.title_bn,
          intro: row.intro,
          intro_bn: row.intro_bn,
        });
      }
    }

    this._recomputeLegFares(Array.from(this.legs.keys()));
  }

  _addSeedLeg(fromId, toId, row, directions) {
    const lid = detUuid(`leg:${fromId}:${toId}:${row.mode}:${row.vehicle_type || ""}`);
    this.legs.set(lid, {
      id: lid,
      from_stop: fromId,
      to_stop: toId,
      mode: row.mode,
      operator: row.operator,
      vehicle_type: row.vehicle_type,
      fare_basis: row.fare_basis,
      fare_type: row.fare_type,
      official_fare: row.official_fare,
      seed_fare_low: row.seed_fare_low,
      seed_fare_high: row.seed_fare_high,
      typical_minutes: row.typical_minutes,
      distance_km: row.distance_km,
      reliability: row.reliability,
      directions,
      notes: row.notes,
      status: "verified",
      created_by: null,
      last_verified_at: row.last_verified_at || new Date(),
    });
    if (row.schedule_type) {
      const schedParams = {};
      if (row.first) schedParams.first = row.first;
      if (row.last) schedParams.last = row.last;
      if (row.interval_min !== null) schedParams.interval_min = row.interval_min;
      this.legSchedules.set(lid, {
        schedule_type: row.schedule_type,
        params: schedParams,
      });
    }
  }

  _recomputeLegFares(legIds) {
    const now = new Date();
    for (const lid of legIds) {
      const leg = this.legs.get(lid);
      if (!leg) continue;
      const obs = this.fareObservations
        .filter((o) => o.leg_id === lid && o.status === "accepted")
        .map((o) => ({
          id: o.id,
          leg_id: o.leg_id,
          amount: Number(o.amount),
          fare_basis: o.fare_basis,
          traveled_at: o.traveled_at,
          source: o.source,
          device_id: o.device_id ?? null,
          status: o.status,
          waited_min: o.context?.waited_min ?? null,
          user_id: o.user_id ?? null,
          weight: o.weight ?? null,
        }));
      const res = aggregateLegFare(
        {
          id: lid,
          fare_basis: leg.fare_basis,
          fare_type: leg.fare_type,
          official_fare: leg.official_fare ?? null,
          seed_fare_low: leg.seed_fare_low ?? null,
          seed_fare_high: leg.seed_fare_high ?? null,
        },
        obs,
        { now },
      );
      this.legFares.set(lid, {
        leg_id: lid,
        median: res.median,
        low: res.low,
        high: res.high,
        n_reports: res.n_reports,
        n_distinct_reporters: res.n_distinct_reporters,
        confidence: res.confidence,
        possible_change: res.possible_change,
        median_wait_min: res.median_wait_min,
      });
    }
  }

  _enrichedLeg(leg) {
    const fs = this.stops.get(leg.from_stop);
    const ts = this.stops.get(leg.to_stop);
    const lf = this.legFares.get(leg.id) || {};
    const ls = this.legSchedules.get(leg.id) || {};
    return {
      ...leg,
      from_id: fs?.id,
      from_name: fs?.name,
      from_name_bn: fs?.name_bn ?? null,
      from_lat: fs?.lat,
      from_lng: fs?.lng,
      from_landmark_hint: fs?.landmark_hint ?? null,
      from_landmark_hint_bn: fs?.landmark_hint_bn ?? null,
      to_id: ts?.id,
      to_name: ts?.name,
      to_name_bn: ts?.name_bn ?? null,
      to_lat: ts?.lat,
      to_lng: ts?.lng,
      to_landmark_hint: ts?.landmark_hint ?? null,
      to_landmark_hint_bn: ts?.landmark_hint_bn ?? null,
      lf_median: lf.median ?? null,
      lf_low: lf.low ?? null,
      lf_high: lf.high ?? null,
      lf_n_reports: lf.n_reports ?? 0,
      lf_confidence: lf.confidence ?? null,
      lf_possible_change: lf.possible_change ?? false,
      lf_median_wait_min: lf.median_wait_min ?? null,
      ls_schedule_type: ls.schedule_type ?? null,
      ls_params: ls.params ?? {},
      current_median: lf.median ?? null,
    };
  }

  _enrichRoutePage(rp) {
    const fs = this.stops.get(rp.from_stop);
    const ts = this.stops.get(rp.to_stop);
    return {
      ...rp,
      from_name: fs.name,
      from_name_bn: fs.name_bn ?? null,
      to_name: ts.name,
      to_name_bn: ts.name_bn ?? null,
    };
  }

  async query(sql, params = []) {
    const n = sql.replace(/\s+/g, " ").trim();

    if (n.includes("similarity(search_text")) {
      const q = String(params[2]).toLowerCase();
      const scored = [];
      for (const s of this.stops.values()) {
        if (s.status !== "verified") continue;
        const prefix = s.name.toLowerCase().startsWith(q) || s.search_text.startsWith(q);
        const contains = s.search_text.includes(q);
        const tokens = s.search_text.split(/\s+/).filter(Boolean);
        let sim = 0.0;
        for (const tok of tokens) {
          const score = tokenSimilarity(q, tok);
          if (score > sim) sim = score;
        }
        if (prefix || contains || sim >= 0.6) {
          scored.push({ tier: prefix ? 0 : contains ? 1 : 2, sim, s });
        }
      }
      scored.sort((a, b) => {
        if (a.tier !== b.tier) return a.tier - b.tier;
        if (a.sim !== b.sim) return b.sim - a.sim;
        return a.s.name.localeCompare(b.s.name);
      });
      return { rows: scored.slice(0, Number(params[6])).map((i) => i.s) };
    }

    if (n.includes("ST_DWithin(")) {
      const lng = Number(params[0]);
      const lat = Number(params[1]);
      const radius = Number(params[4]);
      const stopType = params[5] ?? null;
      const found = [];
      for (const s of this.stops.values()) {
        if (s.status !== "verified") continue;
        if (stopType !== null && s.type !== stopType) continue;
        const dist = haversineM(lat, lng, Number(s.lat), Number(s.lng));
        if (dist <= radius) {
          found.push({ ...s, distance_m: dist });
        }
      }
      found.sort((a, b) => a.distance_m - b.distance_m);
      return { rows: found.slice(0, Number(params[7])) };
    }

    if (n.includes("FROM stops WHERE id = $1")) {
      const s = this.stops.get(String(params[0]));
      if (s && (!n.includes("status = 'verified'") || s.status === "verified")) {
        return { rows: [s] };
      }
      return { rows: [] };
    }

    if (n.includes("FROM legs l JOIN stops ts") && n.includes("WHERE l.from_stop = $1")) {
      const sid = String(params[0]);
      const rows = [];
      for (const lg of this.legs.values()) {
        if (lg.from_stop === sid && lg.status === "verified") {
          rows.push(this._enrichedLeg(lg));
        }
      }
      return { rows };
    }

    if (n.includes("AS stops_count")) {
      let stopsCount = 0;
      for (const s of this.stops.values()) {
        if (s.status === "verified") stopsCount += 1;
      }
      let legsCount = 0;
      for (const lg of this.legs.values()) {
        if (lg.status === "verified") legsCount += 1;
      }
      const fareCount = this.fareObservations.filter((o) => o.status === "accepted").length;
      return {
        rows: [
          {
            stops_count: stopsCount,
            legs_count: legsCount,
            fare_observations_count: fareCount,
            route_pages_count: this.routePages.size,
          },
        ],
      };
    }

    if (
      n.includes("FROM fare_observations fo JOIN legs l ON l.id = fo.leg_id") &&
      n.includes("WHERE l.from_stop = $1")
    ) {
      const sid = String(params[0]);
      const legIds = new Set();
      for (const lg of this.legs.values()) {
        if (lg.from_stop === sid) legIds.add(lg.id);
      }
      const rows = [...this.fareObservations]
        .reverse()
        .filter((o) => legIds.has(o.leg_id) && o.status === "accepted");
      return { rows: rows.slice(0, Number(params[1])) };
    }

    if (n.includes("FROM legs l JOIN stops fs") && n.includes("WHERE l.id = $1")) {
      const lg = this.legs.get(String(params[0]));
      if (lg && lg.status === "verified") {
        return { rows: [this._enrichedLeg(lg)] };
      }
      return { rows: [] };
    }

    if (n.includes("FROM fare_observations WHERE leg_id = $1") && n.includes("status = 'accepted'")) {
      const lid = String(params[0]);
      const rows = [...this.fareObservations]
        .reverse()
        .filter((o) => o.leg_id === lid && o.status === "accepted");
      return { rows: rows.slice(0, Number(params[1])) };
    }

    if (n.includes("GROUP BY s.id ORDER BY outgoing_leg_count")) {
      const hubs = [];
      for (const s of this.stops.values()) {
        if (s.status === "verified" && ["station", "airport", "bus_terminus"].includes(s.type)) {
          let cnt = 0;
          for (const lg of this.legs.values()) {
            if (lg.from_stop === s.id && lg.status === "verified") cnt += 1;
          }
          hubs.push({ ...s, outgoing_leg_count: cnt });
        }
      }
      hubs.sort((a, b) => b.outgoing_leg_count - a.outgoing_leg_count || a.name.localeCompare(b.name));
      return { rows: hubs };
    }

    if (n.includes("GROUP BY 1") && n.includes("FROM legs l")) {
      const counts = new Map();
      for (const [lid, lg] of this.legs.entries()) {
        if (lg.status !== "verified") continue;
        const conf =
          this.legFares.get(lid)?.confidence ||
          ((lg.fare_type === "fixed" || lg.fare_type === "tariff_card") && lg.official_fare
            ? "official"
            : "unverified");
        counts.set(conf, (counts.get(conf) || 0) + 1);
      }
      return {
        rows: Array.from(counts.entries()).map(([confidence, cnt]) => ({ confidence, cnt })),
      };
    }

    if (n.includes("FROM stops WHERE status = 'verified'")) {
      const rows = [];
      for (const s of this.stops.values()) {
        if (s.status === "verified") rows.push(s);
      }
      return { rows };
    }

    if (n.includes("l.from_stop::text AS from_stop")) {
      const rows = [];
      for (const lg of this.legs.values()) {
        if (lg.status === "verified") rows.push(this._enrichedLeg(lg));
      }
      return { rows };
    }

    if (n.includes("FROM transfers")) {
      return { rows: this.transfers };
    }

    if (n.includes("FROM state_rates")) {
      const region = String(params[0]);
      const modes = new Set(params[1]);
      return {
        rows: this.stateRates.filter(
          (r) => (r.region_code === region || r.region_code === "IN") && modes.has(r.mode),
        ),
      };
    }

    if (n.includes("FROM legs l LEFT JOIN leg_fares lf ON lf.leg_id = l.id WHERE l.id = $1")) {
      const lg = this.legs.get(String(params[0]));
      return { rows: lg ? [this._enrichedLeg(lg)] : [] };
    }

    if (n.includes("FROM legs l LEFT JOIN leg_fares lf ON lf.leg_id = l.id WHERE l.id = ANY")) {
      const lids = new Set(params[0].map(String));
      const rows = [];
      for (const lid of lids) {
        if (this.legs.has(lid)) rows.push(this._enrichedLeg(this.legs.get(lid)));
      }
      return { rows };
    }

    if (n.includes("FROM legs l LEFT JOIN leg_fares")) {
      return { rows: Array.from(this.legs.values()).map((lg) => this._enrichedLeg(lg)) };
    }

    if (n.includes("FROM fare_observations WHERE leg_id = $1") && n.includes("AND device_id = $2")) {
      const lid = String(params[0]);
      const dev = String(params[1]);
      const today = new Date().toISOString().slice(0, 10);
      const match = this.fareObservations.find(
        (o) =>
          o.leg_id === lid &&
          o.device_id === dev &&
          new Date(o.created_at).toISOString().slice(0, 10) === today,
      );
      return { rows: match ? [match] : [] };
    }

    if (n.startsWith("INSERT INTO fare_observations")) {
      const obsId = crypto.randomUUID();
      this.fareObservations.push({
        id: obsId,
        leg_id: String(params[0]),
        amount: Number(params[1]),
        fare_basis: String(params[2]),
        vehicle_type: params[3] ?? null,
        time_band: params[4] ?? null,
        traveled_at: params[5],
        source: "community",
        device_id: params[6] ?? null,
        weight: Number(params[7]),
        status: String(params[8]),
        context: JSON.parse(String(params[9])),
        user_id: params[10] ? String(params[10]) : null,
        created_at: new Date(),
      });
      return { rows: [] };
    }

    if (n.startsWith("INSERT INTO trip_feedback")) {
      const fid = crypto.randomUUID();
      this.tripFeedback.push({ id: fid });
      return { rows: [{ id: fid }] };
    }

    if (n.startsWith("INSERT INTO reports")) {
      const rid = crypto.randomUUID();
      this.reports.push({
        id: rid,
        kind: params[0],
        target_type: params[1] ?? null,
        target_id: params[2] ? String(params[2]) : null,
        note: params[3] ?? null,
        device_id: params[4] ?? null,
        status: "open",
        created_at: new Date(),
      });
      return { rows: [{ id: rid }] };
    }

    if (n.includes("SELECT 1 FROM shared_journeys WHERE code = $1")) {
      return { rows: this.sharedJourneys.has(String(params[0])) ? [{ 1: 1 }] : [] };
    }

    if (n.startsWith("INSERT INTO shared_journeys")) {
      this.sharedJourneys.set(String(params[0]), {
        code: String(params[0]),
        journey_snapshot: JSON.parse(String(params[1])),
        created_at: new Date(),
      });
      return { rows: [] };
    }

    if (n.includes("FROM shared_journeys WHERE code = $1")) {
      const row = this.sharedJourneys.get(String(params[0]));
      return { rows: row ? [row] : [] };
    }

    if (n.includes("FROM route_pages rp")) {
      if (n.includes("WHERE rp.slug = $1")) {
        const rp = this.routePages.get(String(params[0]));
        return { rows: rp ? [this._enrichRoutePage(rp)] : [] };
      }
      return {
        rows: Array.from(this.routePages.values())
          .sort((a, b) => a.slug.localeCompare(b.slug))
          .map((rp) => this._enrichRoutePage(rp)),
      };
    }

    if (n.includes("FROM fare_observations fo JOIN legs l") && n.includes("WHERE fo.status = 'held'")) {
      const held = [];
      for (const o of this.fareObservations) {
        if (o.status !== "held") continue;
        const lg = this.legs.get(o.leg_id);
        const fs = lg ? this.stops.get(lg.from_stop) : null;
        const ts = lg ? this.stops.get(lg.to_stop) : null;
        held.push({
          ...o,
          from_name: fs?.name ?? null,
          to_name: ts?.name ?? null,
          mode: lg?.mode ?? null,
        });
      }
      return { rows: held };
    }

    if (n.includes("FROM reports WHERE status = 'open'")) {
      return { rows: this.reports.filter((r) => r.status === "open") };
    }

    if (n.includes("SELECT id::text AS id, leg_id::text AS leg_id, amount, status FROM fare_observations")) {
      const fid = String(params[0]);
      const row = this.fareObservations.find((o) => o.id === fid);
      return { rows: row ? [row] : [] };
    }

    if (n.startsWith("UPDATE fare_observations SET status = $1")) {
      const status = String(params[0]);
      const fid = String(params[1]);
      for (const o of this.fareObservations) {
        if (o.id === fid) o.status = status;
      }
      return { rows: [] };
    }

    if (n.includes("FROM fare_observations WHERE leg_id = ANY")) {
      const lids = new Set(params[0].map(String));
      return {
        rows: this.fareObservations.filter((o) => lids.has(o.leg_id) && o.status === "accepted"),
      };
    }

    if (n.includes("FROM fare_observations WHERE status = 'accepted'")) {
      return { rows: this.fareObservations.filter((o) => o.status === "accepted") };
    }

    if (n.startsWith("INSERT INTO leg_fares")) {
      this.legFares.set(String(params[0]), {
        leg_id: String(params[0]),
        median: params[1],
        low: params[2],
        high: params[3],
        n_reports: params[4],
        n_distinct_reporters: params[5],
        confidence: params[6],
        possible_change: params[7],
        median_wait_min: params[8],
      });
      return { rows: [] };
    }

    if (n.includes("SELECT id::text AS id, kind, status FROM reports")) {
      const rid = String(params[0]);
      const row = this.reports.find((r) => r.id === rid);
      return { rows: row ? [row] : [] };
    }

    if (n.startsWith("UPDATE reports SET status = $1")) {
      const status = String(params[0]);
      const rid = String(params[1]);
      for (const r of this.reports) {
        if (r.id === rid) r.status = status;
      }
      return { rows: [] };
    }

    if (n.startsWith("INSERT INTO audit_log")) {
      this.auditLog.push({ actor: params[0], action: params[1] });
      return { rows: [] };
    }

    if (n.includes("UPDATE email_otps SET consumed_at = now() WHERE email = $1")) {
      for (const row of this.emailOtps) {
        if (row.email === String(params[0]) && row.consumed_at === null) {
          row.consumed_at = new Date();
        }
      }
      return { rows: [] };
    }

    if (n.startsWith("INSERT INTO email_otps")) {
      this.emailOtps.push({
        id: crypto.randomUUID(),
        email: String(params[0]),
        code_hash: String(params[1]),
        expires_at: params[2],
        attempts: 0,
        consumed_at: null,
        ip: params[3],
      });
      return { rows: [] };
    }

    if (n.includes("FROM email_otps WHERE email = $1")) {
      const now = Date.now();
      const matches = [...this.emailOtps]
        .reverse()
        .filter(
          (r) =>
            r.email === String(params[0]) &&
            r.consumed_at === null &&
            new Date(r.expires_at).getTime() > now,
        );
      return { rows: matches.slice(0, 1) };
    }

    if (n.startsWith("UPDATE email_otps SET attempts = $1")) {
      const [attempts, , maxAttempts, oid] = params;
      for (const r of this.emailOtps) {
        if (r.id === String(oid)) {
          r.attempts = Number(attempts);
          if (Number(attempts) >= Number(maxAttempts)) {
            r.consumed_at = new Date();
          }
        }
      }
      return { rows: [] };
    }

    if (n.startsWith("UPDATE email_otps SET consumed_at = now() WHERE id =")) {
      for (const r of this.emailOtps) {
        if (r.id === String(params[0])) r.consumed_at = new Date();
      }
      return { rows: [] };
    }

    if (n.includes("FROM users WHERE email = $1")) {
      const email = String(params[0]);
      for (const u of this.users.values()) {
        if (u.email === email) return { rows: [u] };
      }
      return { rows: [] };
    }

    if (n.includes("FROM users WHERE id = $1")) {
      const u = this.users.get(String(params[0]));
      return { rows: u ? [u] : [] };
    }

    if (n.startsWith("INSERT INTO users")) {
      const uid = crypto.randomUUID();
      const user = {
        id: uid,
        google_sub: params[0],
        email: String(params[1]),
        display_name: null,
        language: "en",
        role: String(params[2]),
        trust_score: 1.0,
        banned: false,
        consent_at: params[3],
      };
      this.users.set(uid, user);
      return { rows: [user] };
    }

    if (n.startsWith("UPDATE users SET google_sub = $1")) {
      const u = this.users.get(String(params[1]));
      if (u) u.google_sub = params[0];
      return { rows: [] };
    }

    if (n.startsWith("UPDATE users SET consent_at = $1")) {
      const u = this.users.get(String(params[1]));
      if (u) u.consent_at = params[0];
      return { rows: [] };
    }

    if (n.startsWith("UPDATE users SET banned = true")) {
      const u = this.users.get(String(params[0]));
      if (u) u.banned = true;
      return { rows: [] };
    }

    if (n.startsWith("UPDATE users SET display_name = $1")) {
      const [disp, lang, uid] = params;
      const u = this.users.get(String(uid));
      if (u) {
        u.display_name = disp;
        u.language = lang;
        return { rows: [u] };
      }
      return { rows: [] };
    }

    if (n.startsWith("INSERT INTO refresh_tokens")) {
      this.refreshTokens.push({
        id: crypto.randomUUID(),
        user_id: String(params[0]),
        token_hash: String(params[1]),
        expires_at: params[2],
        revoked_at: null,
      });
      return { rows: [] };
    }

    if (n.includes("FROM refresh_tokens rt JOIN users u")) {
      const now = Date.now();
      const rt = this.refreshTokens.find(
        (r) =>
          r.token_hash === String(params[0]) &&
          r.revoked_at === null &&
          new Date(r.expires_at).getTime() > now,
      );
      if (rt && this.users.has(rt.user_id)) {
        return { rows: [{ ...this.users.get(rt.user_id), token_id: rt.id }] };
      }
      return { rows: [] };
    }

    if (n.startsWith("UPDATE refresh_tokens SET revoked_at = now() WHERE id =")) {
      for (const r of this.refreshTokens) {
        if (r.id === String(params[0])) r.revoked_at = new Date();
      }
      return { rows: [] };
    }

    if (n.startsWith("UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash =")) {
      for (const r of this.refreshTokens) {
        if (r.token_hash === String(params[0])) r.revoked_at = new Date();
      }
      return { rows: [] };
    }

    if (n.startsWith("INSERT INTO saved_trips")) {
      const uid = String(params[0]);
      const journeyJson = String(params[1]);
      const shash = String(params[2]);
      let existing = this.savedTrips.find((t) => t.user_id === uid && t.snapshot_hash === shash);
      if (!existing) {
        existing = {
          id: crypto.randomUUID(),
          user_id: uid,
          journey: JSON.parse(journeyJson),
          snapshot_hash: shash,
          created_at: new Date(),
        };
        this.savedTrips.push(existing);
      } else {
        existing.journey = JSON.parse(journeyJson);
      }
      return { rows: [existing] };
    }

    if (n.startsWith("SELECT") && n.includes("FROM saved_trips")) {
      return { rows: this.savedTrips.filter((t) => t.user_id === String(params[0])) };
    }

    if (n.startsWith("DELETE FROM saved_trips WHERE id = $1")) {
      const tid = String(params[0]);
      const uid = String(params[1]);
      const idx = this.savedTrips.findIndex((t) => t.id === tid && t.user_id === uid);
      if (idx !== -1) {
        this.savedTrips.splice(idx, 1);
        return { rows: [{ id: tid }] };
      }
      return { rows: [] };
    }

    if (n.startsWith("DELETE FROM saved_trips WHERE user_id = $1")) {
      this.savedTrips = this.savedTrips.filter((t) => t.user_id !== String(params[0]));
      return { rows: [] };
    }

    if (n.startsWith("DELETE FROM users WHERE id = $1")) {
      this.users.delete(String(params[0]));
      return { rows: [] };
    }

    if (n.startsWith("INSERT INTO stops")) {
      const sid = crypto.randomUUID();
      this.stops.set(sid, {
        id: sid,
        name: String(params[0]),
        name_bn: params[1] ?? null,
        aliases: [...(params[2] || [])],
        search_text: String(params[3]),
        type: String(params[4]),
        lng: Number(params[5]),
        lat: Number(params[6]),
        landmark_hint: params[7] ?? null,
        landmark_hint_bn: params[8] ?? null,
        photo_urls: [],
        zone: String(params[9]),
        region_code: String(params[10]),
        status: "pending",
        created_by: String(params[11]),
      });
      return { rows: [{ id: sid }] };
    }

    if (n.startsWith("INSERT INTO legs")) {
      const lid = crypto.randomUUID();
      this.legs.set(lid, {
        id: lid,
        from_stop: String(params[0]),
        to_stop: String(params[1]),
        mode: String(params[2]),
        operator: params[3] ?? null,
        vehicle_type: params[4] ?? null,
        fare_basis: String(params[5]),
        fare_type: String(params[6]),
        seed_fare_low: params[7] ?? null,
        seed_fare_high: params[8] ?? null,
        typical_minutes: Number(params[9]),
        notes: params[10] ?? null,
        status: "pending",
        reliability: 0.8,
        directions: [],
        created_by: String(params[11]),
      });
      return { rows: [{ id: lid }] };
    }

    return { rows: [] };
  }
}

let demoConn = null;

export function getDemoConn() {
  if (!demoConn) {
    demoConn = new DemoConnection();
  }
  return demoConn;
}

export function resetDemoConn() {
  demoConn = null;
}
