import { Router } from "express";
import { z } from "zod";
import { AppError, parseUuidOrThrow, validateOrThrow } from "../core/errors.js";
import { checkWriteLimits } from "../core/ratelimit.js";
import { requireActiveUser, verifyTurnstileIfConfigured } from "../core/security.js";
import { getDbFromRequest } from "../db/pool.js";
import * as readQueries from "../db/queries/reads.js";
import { LangSchema, SuggestStopRequestSchema } from "../schemas/requests.js";
import { buildSearchText, VALID_STOP_TYPES } from "../services/imports.js";
import {
  buildFareObservationItem,
  buildLegFare,
  buildSchedule,
  buildStopRef,
  formatIso,
  pickLocalizedHint,
} from "./_mappers.js";

export const stopsRouter = Router();

const ALL_CONFIDENCES = ["official", "strong", "good", "early", "unverified"];

const NearQuerySchema = z.object({
  near: z.string().min(1),
  radius: z.coerce.number().gt(0).lte(50000).default(1000.0),
  type: z.string().optional(),
  lang: LangSchema.default("en"),
});

const LangQuerySchema = z.object({
  lang: LangSchema.default("en"),
});

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function parseNear(near) {
  const parts = String(near)
    .split(",")
    .map((p) => p.trim());
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new AppError(422, "invalid_coordinates", "near must be lat,lng");
  }
  const lat = Number(parts[0]);
  const lng = Number(parts[1]);
  if (Number.isNaN(lat) || Number.isNaN(lng)) {
    throw new AppError(422, "invalid_coordinates", "near must be numeric lat,lng");
  }
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    throw new AppError(422, "invalid_coordinates", "near coordinates out of range");
  }
  return [lat, lng];
}

stopsRouter.get(
  "/stops",
  asyncHandler(async (req, res) => {
    const query = validateOrThrow(NearQuerySchema, req.query);
    const [lat, lng] = parseNear(query.near);
    const conn = getDbFromRequest(req);
    const rows = await readQueries.findNearStops(
      conn,
      lat,
      lng,
      query.radius,
      query.type ?? null,
    );
    const stops = rows.map((row) => ({
      id: String(row.id),
      name: String(row.name),
      name_bn: row.name_bn ?? null,
      type: String(row.type),
      lat: Number(row.lat),
      lng: Number(row.lng),
      distance_m: Math.round(Number(row.distance_m) * 10) / 10,
      landmark_hint: pickLocalizedHint(row.landmark_hint, row.landmark_hint_bn, query.lang),
      photo_urls: Array.isArray(row.photo_urls) ? [...row.photo_urls] : [],
      zone: String(row.zone),
      region_code: String(row.region_code),
      last_verified_at: formatIso(row.last_verified_at),
    }));
    res.json({ stops });
  }),
);

stopsRouter.get(
  "/stops/:stopId",
  asyncHandler(async (req, res) => {
    const stopId = parseUuidOrThrow(req.params.stopId, "stop_id");
    const query = validateOrThrow(LangQuerySchema, req.query);
    const conn = getDbFromRequest(req);

    const stop = await readQueries.getStopById(conn, stopId);
    if (!stop) {
      throw new AppError(404, "not_found", "Stop not found");
    }

    const legRows = await readQueries.getOutgoingLegsForStop(conn, stopId);
    const fareRows = await readQueries.getRecentFaresForStop(conn, stopId);

    const outgoingLegs = legRows.map((row) => ({
      id: String(row.id),
      mode: String(row.mode),
      operator: row.operator ?? null,
      vehicle_type: row.vehicle_type ?? null,
      typical_minutes: Number(row.typical_minutes),
      distance_km:
        row.distance_km !== null && row.distance_km !== undefined
          ? Number(row.distance_km)
          : null,
      reliability: Number(row.reliability),
      to_stop: buildStopRef(row, { prefix: "to_", lang: query.lang }),
      fare: buildLegFare(row),
      schedule: buildSchedule(row),
    }));

    res.json({
      id: String(stop.id),
      name: String(stop.name),
      name_bn: stop.name_bn ?? null,
      aliases: Array.isArray(stop.aliases) ? [...stop.aliases] : [],
      type: String(stop.type),
      lat: Number(stop.lat),
      lng: Number(stop.lng),
      landmark_hint: pickLocalizedHint(stop.landmark_hint, stop.landmark_hint_bn, query.lang),
      landmark_hint_bn: stop.landmark_hint_bn ?? null,
      photo_urls: Array.isArray(stop.photo_urls) ? [...stop.photo_urls] : [],
      zone: String(stop.zone),
      region_code: String(stop.region_code),
      last_verified_at: formatIso(stop.last_verified_at),
      outgoing_legs: outgoingLegs,
      recent_fares: fareRows.map(buildFareObservationItem),
    });
  }),
);

stopsRouter.get(
  "/hubs",
  asyncHandler(async (req, res) => {
    const query = validateOrThrow(LangQuerySchema, req.query);
    const conn = getDbFromRequest(req);
    const rows = await readQueries.listHubStops(conn);
    const hubs = rows.map((row) => ({
      id: String(row.id),
      name: String(row.name),
      name_bn: row.name_bn ?? null,
      type: String(row.type),
      lat: Number(row.lat),
      lng: Number(row.lng),
      landmark_hint: pickLocalizedHint(row.landmark_hint, row.landmark_hint_bn, query.lang),
      photo_urls: Array.isArray(row.photo_urls) ? [...row.photo_urls] : [],
      zone: String(row.zone),
      outgoing_leg_count: Number(row.outgoing_leg_count || 0),
    }));
    res.json({ hubs });
  }),
);

stopsRouter.get(
  "/coverage",
  asyncHandler(async (req, res) => {
    const conn = getDbFromRequest(req);
    const stats = await readQueries.getCoverageStats(conn);
    const mix = Object.fromEntries(ALL_CONFIDENCES.map((c) => [c, 0]));
    for (const row of stats.mix_rows || []) {
      const conf = row.confidence;
      if (conf in mix) {
        mix[conf] = Number(row.cnt || 0);
      }
    }
    res.json({
      zone: String(stats.zone || "kolkata"),
      stops_count: Number(stats.stops_count || 0),
      legs_count: Number(stats.legs_count || 0),
      fare_observations_count: Number(stats.fare_observations_count || 0),
      route_pages_count: Number(stats.route_pages_count || 0),
      confidence_mix: mix,
      mode_ranges: (stats.mode_ranges || [])
        .filter((r) => r && r.mode)
        .map((r) => ({
          mode: String(r.mode),
          leg_count: Number(r.leg_count || 0),
          min_fare: r.min_fare !== null && r.min_fare !== undefined ? Number(r.min_fare) : null,
          max_fare: r.max_fare !== null && r.max_fare !== undefined ? Number(r.max_fare) : null,
        })),
    });
  }),
);

stopsRouter.post(
  "/stops",
  asyncHandler(async (req, res) => {
    const body = validateOrThrow(SuggestStopRequestSchema, req.body);
    const conn = getDbFromRequest(req);
    const user = await requireActiveUser(req, conn);

    await verifyTurnstileIfConfigured(req, body.turnstile_token);
    const deviceId = req.get("x-device-id") || null;
    checkWriteLimits(req, deviceId, String(user.id));

    const stopType = body.type.trim().toLowerCase();
    if (!VALID_STOP_TYPES.has(stopType)) {
      throw new AppError(422, "invalid_stop_type", `Invalid stop type: ${body.type}`);
    }

    const searchText = buildSearchText(body.name, body.name_bn ?? null, body.aliases);
    const row = await conn.transaction(async (tx) => {
      const inserted = await tx.query(
        `
        INSERT INTO stops (
          name, name_bn, aliases, search_text, type, location,
          landmark_hint, landmark_hint_bn, zone, region_code,
          source, status, created_by
        ) VALUES (
          $1, $2, $3, $4, $5, ST_SetSRID(ST_MakePoint($6, $7), 4326)::geography,
          $8, $9, $10, $11, 'community', 'pending', $12::uuid
        )
        RETURNING id::text AS id
        `,
        [
          body.name.trim(),
          body.name_bn ?? null,
          body.aliases,
          searchText,
          stopType,
          body.lng,
          body.lat,
          body.landmark_hint ?? null,
          body.landmark_hint_bn ?? null,
          body.zone.trim().toLowerCase(),
          body.region_code.trim().toUpperCase(),
          user.id,
        ],
      );
      return inserted.rows[0] ?? null;
    });

    res.json({ ok: true, id: row ? String(row.id) : null });
  }),
);
