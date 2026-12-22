import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { AppError, validateOrThrow } from "../core/errors.js";
import { checkSearchLimits } from "../core/ratelimit.js";
import { TTLCache } from "../core/ttlCache.js";
import { getDbFromRequest } from "../db/pool.js";
import {
  LangSchema,
  SearchRequestSchema,
  ShareJourneyRequestSchema,
} from "../schemas/requests.js";
import { buildBaselineJourney } from "../services/baseline.js";
import { buildBookingLinks } from "../services/deeplinks.js";
import { buildGraph, findJourneys, haversineM } from "../services/routing.js";
import { buildStopRef, formatIso } from "./_mappers.js";

export const journeysRouter = Router();

export const SEARCH_CACHE_TTL_MS = 10 * 60 * 1000;
export const SNAPSHOT_CACHE_TTL_MS = 60 * 60 * 1000;
export const THIN_DATA_NOTICE = "Fare estimates are based on limited reports. Add what you know.";
export const REGION_LOOKUP_MAX_M = 50000.0;

const LangQuerySchema = z.object({
  lang: LangSchema.default("en"),
});

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function ensureJourneyCaches(app) {
  if (!app.locals.searchCache) {
    app.locals.searchCache = new TTLCache({ maxsize: 1024, ttlMs: SEARCH_CACHE_TTL_MS });
  }
  if (!app.locals.snapshotCache) {
    app.locals.snapshotCache = new TTLCache({ maxsize: 2048, ttlMs: SNAPSHOT_CACHE_TTL_MS });
  }
  return [app.locals.searchCache, app.locals.snapshotCache];
}

export async function getCachedGraph(app, conn) {
  if (!app.locals.transportGraph) {
    app.locals.transportGraph = await buildGraph(conn);
  }
  return app.locals.transportGraph;
}

export async function rebuildCachedGraph(app, conn) {
  const graph = await buildGraph(conn);
  app.locals.transportGraph = graph;
  if (app.locals.searchCache) {
    app.locals.searchCache.clear();
  }
  return graph;
}

function endpointCacheKey(point) {
  if ("stop_id" in point) {
    return `stop:${point.stop_id}`;
  }
  return `coord:${point.lat.toFixed(4)},${point.lng.toFixed(4)}`;
}

function resolveStopRefAndRegion(graph, point, label, lang) {
  if ("stop_id" in point) {
    const stop = graph.stops.get(point.stop_id);
    if (!stop) {
      throw new AppError(404, "not_found", `Stop not found: ${point.stop_id}`);
    }
    return [buildStopRef(stop, { lang }), String(stop.region_code || "IN")];
  }

  let nearestRegion = "IN";
  let bestDist = REGION_LOOKUP_MAX_M;
  for (const stop of graph.stops.values()) {
    const dist = haversineM(point.lat, point.lng, Number(stop.lat), Number(stop.lng));
    if (dist <= bestDist) {
      bestDist = dist;
      nearestRegion = String(stop.region_code || "IN");
    }
  }
  const ref = {
    id: null,
    name: label,
    name_bn: null,
    lat: point.lat,
    lng: point.lng,
    landmark_hint: null,
  };
  return [ref, nearestRegion];
}

function attachBookingLinks(journey) {
  if (!journey.legs || journey.legs.length === 0) return journey;
  const first = journey.legs[0].from;
  const last = journey.legs[journey.legs.length - 1].to;
  const distKm = haversineM(first.lat, first.lng, last.lat, last.lng) / 1000.0;
  const links = buildBookingLinks(first.lat, first.lng, last.lat, last.lng, {
    modes: journey.legs.map((leg) => leg.mode),
    distanceKm: distKm,
  });
  return { ...journey, booking_links: links };
}

journeysRouter.post(
  "/journeys/search",
  asyncHandler(async (req, res) => {
    const body = validateOrThrow(SearchRequestSchema, req.body);
    const deviceId = req.get("x-device-id") || null;
    checkSearchLimits(req, deviceId);

    const conn = getDbFromRequest(req);
    const [searchCache, snapshotCache] = ensureJourneyCaches(req.app);
    const graph = await getCachedGraph(req.app, conn);

    const [originRef, originRegion] = resolveStopRefAndRegion(graph, body.origin, "Origin", body.lang);
    const [destRef] = resolveStopRefAndRegion(graph, body.destination, "Destination", body.lang);

    const cacheKey = JSON.stringify([
      endpointCacheKey(body.origin),
      endpointCacheKey(body.destination),
      body.preference,
      body.group_size,
      body.max_transfers,
      [...body.avoid_modes].sort(),
      body.lang,
    ]);

    const cached = searchCache.get(cacheKey);
    if (cached !== undefined) {
      snapshotCache.set(cached.search_id, cached);
      res.json(cached);
      return;
    }

    const useDbSnap = req.app.locals.useDbSnapping !== false;
    let journeys = await findJourneys(graph, body, useDbSnap ? conn : null);
    let notice = null;

    if (journeys.length > 0) {
      journeys = journeys.map(attachBookingLinks);
      if (journeys.every((j) => j.fare.confidence === "unverified" || j.fare.confidence === "early")) {
        notice = THIN_DATA_NOTICE;
      }
    } else {
      const orsApiKey = req.app.locals.settings?.orsApiKey || "";
      const baseline = await buildBaselineJourney(conn, {
        originRef,
        destRef,
        originRegion,
        groupSize: body.group_size,
        orsApiKey,
      });
      journeys = [baseline];
      notice = baseline.notice;
    }

    const searchId = `s-${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;
    const response = { search_id: searchId, journeys, notice };
    searchCache.set(cacheKey, response);
    snapshotCache.set(searchId, response);
    res.json(response);
  }),
);

const SHARE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export function generateShareCode() {
  let out = "";
  for (let i = 0; i < 8; i++) {
    out += SHARE_ALPHABET[crypto.randomInt(SHARE_ALPHABET.length)];
  }
  return out;
}

journeysRouter.post(
  "/journeys/share",
  asyncHandler(async (req, res) => {
    const body = validateOrThrow(ShareJourneyRequestSchema, req.body);
    const conn = getDbFromRequest(req);

    let snapshot = body.journey_snapshot ?? null;
    if (snapshot === null && body.search_id && body.journey_id) {
      const [, snapshotCache] = ensureJourneyCaches(req.app);
      const cached = snapshotCache.get(body.search_id);
      if (cached) {
        const match = cached.journeys.find((j) => j.id === body.journey_id);
        if (match) snapshot = match;
      }
    }

    if (snapshot === null) {
      throw new AppError(
        422,
        "invalid_share_payload",
        "Provide journey_snapshot or valid search_id and journey_id",
      );
    }

    let code = "";
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = generateShareCode();
      const exists = await conn.query("SELECT 1 FROM shared_journeys WHERE code = $1", [candidate]);
      if (exists.rows.length === 0) {
        code = candidate;
        break;
      }
    }
    if (!code) code = generateShareCode();

    await conn.transaction(async (tx) => {
      await tx.query(
        `
        INSERT INTO shared_journeys (code, journey_snapshot)
        VALUES ($1, $2::jsonb)
        `,
        [code, JSON.stringify(snapshot)],
      );
    });

    res.json({ code, url: `/s/${code}` });
  }),
);

journeysRouter.get(
  "/journeys/:searchId/:journeyId",
  asyncHandler(async (req, res) => {
    const [, snapshotCache] = ensureJourneyCaches(req.app);
    const cached = snapshotCache.get(req.params.searchId);
    if (!cached) {
      throw new AppError(404, "not_found", "Search snapshot not found or expired");
    }
    const journey = cached.journeys.find((j) => j.id === req.params.journeyId);
    if (!journey) {
      throw new AppError(404, "not_found", "Journey not found");
    }
    res.json(journey);
  }),
);

journeysRouter.get(
  "/s/:code",
  asyncHandler(async (req, res) => {
    const conn = getDbFromRequest(req);
    const result = await conn.query(
      `
      SELECT code, journey_snapshot, created_at
      FROM shared_journeys
      WHERE code = $1
        AND (expires_at IS NULL OR expires_at > now())
      `,
      [req.params.code],
    );
    const row = result.rows[0];
    if (!row) {
      throw new AppError(404, "not_found", "Shared journey not found");
    }
    res.json({
      code: String(row.code),
      journey_snapshot: { ...(row.journey_snapshot || {}) },
      created_at: formatIso(row.created_at) || "",
    });
  }),
);

function rowToRoutePage(row) {
  let confidence = null;
  if (row.has_official) confidence = "official";
  else if (row.has_strong) confidence = "strong";
  else if (row.has_good) confidence = "good";
  else if (row.has_early) confidence = "early";
  else if (Number(row.leg_count || 0) > 0) confidence = "unverified";

  return {
    slug: String(row.slug),
    from_stop: String(row.from_stop),
    to_stop: String(row.to_stop),
    from_name: String(row.from_name),
    from_name_bn: row.from_name_bn ?? null,
    to_name: String(row.to_name),
    to_name_bn: row.to_name_bn ?? null,
    title: String(row.title),
    title_bn: row.title_bn ?? null,
    intro: row.intro ?? null,
    intro_bn: row.intro_bn ?? null,
    leg_count: row.leg_count !== undefined && row.leg_count !== null ? Number(row.leg_count) : undefined,
    min_fare: row.min_fare !== undefined && row.min_fare !== null ? Number(row.min_fare) : null,
    max_fare: row.max_fare !== undefined && row.max_fare !== null ? Number(row.max_fare) : null,
    n_reports: row.n_reports !== undefined && row.n_reports !== null ? Number(row.n_reports) : 0,
    confidence,
  };
}

journeysRouter.get(
  "/route-pages",
  asyncHandler(async (req, res) => {
    const conn = getDbFromRequest(req);
    const result = await conn.query(
      `
      SELECT
        rp.slug,
        rp.from_stop::text AS from_stop,
        rp.to_stop::text AS to_stop,
        fs.name AS from_name,
        fs.name_bn AS from_name_bn,
        ts.name AS to_name,
        ts.name_bn AS to_name_bn,
        rp.title,
        rp.title_bn,
        rp.intro,
        rp.intro_bn,
        COUNT(l.id)::int AS leg_count,
        MIN(COALESCE(lf.low, lf.median, l.official_fare, l.seed_fare_low)) AS min_fare,
        MAX(COALESCE(lf.high, lf.median, l.official_fare, l.seed_fare_high)) AS max_fare,
        COALESCE(SUM(COALESCE(lf.n_reports, 0)), 0)::int AS n_reports,
        BOOL_OR(
          COALESCE(
            lf.confidence,
            CASE
              WHEN l.fare_type IN ('fixed', 'tariff_card') AND l.official_fare IS NOT NULL
                THEN 'official'
              ELSE 'unverified'
            END
          ) = 'official'
        ) AS has_official,
        BOOL_OR(lf.confidence = 'strong') AS has_strong,
        BOOL_OR(lf.confidence = 'good') AS has_good,
        BOOL_OR(lf.confidence = 'early') AS has_early
      FROM route_pages rp
      JOIN stops fs ON fs.id = rp.from_stop
      JOIN stops ts ON ts.id = rp.to_stop
      LEFT JOIN legs l
        ON l.from_stop = rp.from_stop
       AND l.to_stop = rp.to_stop
       AND l.status = 'verified'
      LEFT JOIN leg_fares lf ON lf.leg_id = l.id
      GROUP BY
        rp.slug, rp.from_stop, rp.to_stop,
        fs.name, fs.name_bn, ts.name, ts.name_bn,
        rp.title, rp.title_bn, rp.intro, rp.intro_bn
      ORDER BY COUNT(l.id) DESC, rp.slug ASC
      `,
    );
    res.json({ route_pages: result.rows.map(rowToRoutePage) });
  }),
);

journeysRouter.get(
  "/route-pages/:slug",
  asyncHandler(async (req, res) => {
    const query = validateOrThrow(LangQuerySchema, req.query);
    const conn = getDbFromRequest(req);
    const result = await conn.query(
      `
      SELECT
        rp.slug,
        rp.from_stop::text AS from_stop,
        rp.to_stop::text AS to_stop,
        fs.name AS from_name,
        fs.name_bn AS from_name_bn,
        ts.name AS to_name,
        ts.name_bn AS to_name_bn,
        rp.title,
        rp.title_bn,
        rp.intro,
        rp.intro_bn
      FROM route_pages rp
      JOIN stops fs ON fs.id = rp.from_stop
      JOIN stops ts ON ts.id = rp.to_stop
      WHERE rp.slug = $1
      `,
      [req.params.slug],
    );
    const row = result.rows[0];
    if (!row) {
      throw new AppError(404, "not_found", "Route page not found");
    }

    const summary = rowToRoutePage(row);
    const graph = await getCachedGraph(req.app, conn);
    const searchReq = {
      origin: { stop_id: summary.from_stop },
      destination: { stop_id: summary.to_stop },
      preference: "cheapest",
      group_size: 1,
      max_transfers: 3,
      avoid_modes: [],
      lang: query.lang,
    };

    const useDbSnap = req.app.locals.useDbSnapping !== false;
    let journeys = await findJourneys(graph, searchReq, useDbSnap ? conn : null);
    let notice = null;

    if (journeys.length > 0) {
      journeys = journeys.map(attachBookingLinks);
      if (journeys.every((j) => j.fare.confidence === "unverified" || j.fare.confidence === "early")) {
        notice = THIN_DATA_NOTICE;
      }
    } else if (graph.stops.has(summary.from_stop) && graph.stops.has(summary.to_stop)) {
      const [originRef, originRegion] = resolveStopRefAndRegion(
        graph,
        searchReq.origin,
        summary.from_name,
        query.lang,
      );
      const [destRef] = resolveStopRefAndRegion(
        graph,
        searchReq.destination,
        summary.to_name,
        query.lang,
      );
      const baseline = await buildBaselineJourney(conn, {
        originRef,
        destRef,
        originRegion,
        groupSize: 1,
        orsApiKey: req.app.locals.settings?.orsApiKey || "",
      });
      journeys = [baseline];
      notice = baseline.notice;
    }

    res.json({ route_page: summary, journeys, notice });
  }),
);
