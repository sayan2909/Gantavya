import { Router } from "express";
import { z } from "zod";
import { AppError, parseUuidOrThrow, validateOrThrow } from "../core/errors.js";
import { checkWriteLimits } from "../core/ratelimit.js";
import { requireActiveUser, verifyTurnstileIfConfigured } from "../core/security.js";
import { getDbFromRequest } from "../db/pool.js";
import * as readQueries from "../db/queries/reads.js";
import { LangSchema, SuggestLegRequestSchema } from "../schemas/requests.js";
import { VALID_MODES } from "../services/imports.js";
import {
  buildFareObservationItem,
  buildLegFare,
  buildSchedule,
  buildStopRef,
  formatIso,
  localizeDirections,
} from "./_mappers.js";

export const legsRouter = Router();

const LangQuerySchema = z.object({
  lang: LangSchema.default("en"),
});

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

legsRouter.get(
  "/legs/:legId",
  asyncHandler(async (req, res) => {
    const legId = parseUuidOrThrow(req.params.legId, "leg_id");
    const query = validateOrThrow(LangQuerySchema, req.query);
    const conn = getDbFromRequest(req);

    const row = await readQueries.getLegById(conn, legId);
    if (!row) {
      throw new AppError(404, "not_found", "Leg not found");
    }

    const history = await readQueries.getFareHistoryForLeg(conn, legId);
    res.json({
      id: String(row.id),
      from_stop: buildStopRef(row, { prefix: "from_", lang: query.lang }),
      to_stop: buildStopRef(row, { prefix: "to_", lang: query.lang }),
      mode: String(row.mode),
      operator: row.operator ?? null,
      vehicle_type: row.vehicle_type ?? null,
      fare_basis: row.fare_basis,
      fare_type: String(row.fare_type),
      typical_minutes: Number(row.typical_minutes),
      distance_km:
        row.distance_km !== null && row.distance_km !== undefined
          ? Number(row.distance_km)
          : null,
      reliability: Number(row.reliability),
      directions: localizeDirections(row.directions, query.lang),
      notes: row.notes ?? null,
      last_verified_at: formatIso(row.last_verified_at),
      fare: buildLegFare(row),
      schedule: buildSchedule(row),
      fare_history: history.map(buildFareObservationItem),
    });
  }),
);

legsRouter.post(
  "/legs",
  asyncHandler(async (req, res) => {
    const body = validateOrThrow(SuggestLegRequestSchema, req.body);
    const conn = getDbFromRequest(req);
    const user = await requireActiveUser(req, conn);

    await verifyTurnstileIfConfigured(req, body.turnstile_token);
    const deviceId = req.get("x-device-id") || null;
    checkWriteLimits(req, deviceId, String(user.id));

    if (body.from_stop === body.to_stop) {
      throw new AppError(422, "invalid_leg", "from_stop and to_stop must differ");
    }
    const mode = body.mode.trim().toLowerCase();
    if (!VALID_MODES.has(mode)) {
      throw new AppError(422, "invalid_mode", `Invalid mode: ${body.mode}`);
    }

    const row = await conn.transaction(async (tx) => {
      const inserted = await tx.query(
        `
        INSERT INTO legs (
          from_stop, to_stop, mode, operator, vehicle_type,
          fare_basis, fare_type, seed_fare_low, seed_fare_high,
          typical_minutes, notes, status, source, created_by
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'pending', 'community', $12::uuid
        )
        RETURNING id::text AS id
        `,
        [
          body.from_stop,
          body.to_stop,
          mode,
          body.operator ?? null,
          body.vehicle_type ?? null,
          body.fare_basis,
          body.fare_type,
          body.seed_fare_low ?? null,
          body.seed_fare_high ?? null,
          body.typical_minutes,
          body.notes ?? null,
          user.id,
        ],
      );
      return inserted.rows[0] ?? null;
    });

    res.json({ ok: true, id: row ? String(row.id) : null });
  }),
);
