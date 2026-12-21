import { Router } from "express";
import { AppError, validateOrThrow } from "../core/errors.js";
import { checkWriteLimits } from "../core/ratelimit.js";
import {
  getCurrentUser,
  requireDeviceId,
  verifyTurnstileIfConfigured,
} from "../core/security.js";
import { getDbFromRequest } from "../db/pool.js";
import { FareReportRequestSchema } from "../schemas/requests.js";
import { SANITY_MAX_RATIO, SANITY_MIN_RATIO, WEIGHT_ANON_COMMUNITY } from "../services/fares.js";

export const faresRouter = Router();

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function computeReference(leg) {
  if (leg.current_median !== null && leg.current_median !== undefined && Number(leg.current_median) > 0) {
    return Number(leg.current_median);
  }
  if (leg.official_fare !== null && leg.official_fare !== undefined && Number(leg.official_fare) > 0) {
    return Number(leg.official_fare);
  }
  const low = leg.seed_fare_low;
  const high = leg.seed_fare_high;
  if (low !== null && low !== undefined && high !== null && high !== undefined) {
    const mid = (Number(low) + Number(high)) / 2.0;
    return mid > 0 ? mid : null;
  }
  return null;
}

export function computeSignedInWeight(trustScore) {
  return Math.min(1.2, Math.max(0.3, 0.6 * trustScore));
}

faresRouter.post(
  "/fares",
  asyncHandler(async (req, res) => {
    const deviceId = requireDeviceId(req);
    const body = validateOrThrow(FareReportRequestSchema, req.body);
    const conn = getDbFromRequest(req);
    const user = await getCurrentUser(req, conn);

    if (body.hp.trim()) {
      res.json({ ok: true, id: null });
      return;
    }

    if (user && user.banned) {
      throw new AppError(403, "forbidden", "Account is suspended");
    }

    await verifyTurnstileIfConfigured(req, body.turnstile_token);
    const userId = user ? String(user.id) : null;
    checkWriteLimits(req, deviceId, userId);

    const legRes = await conn.query(
      `
      SELECT
        l.id::text AS id,
        l.fare_basis,
        l.fare_type,
        l.official_fare,
        l.seed_fare_low,
        l.seed_fare_high,
        lf.median AS current_median
      FROM legs l
      LEFT JOIN leg_fares lf ON lf.leg_id = l.id
      WHERE l.id = $1::uuid AND l.status = 'verified'
      `,
      [body.leg_id],
    );
    const leg = legRes.rows[0];
    if (!leg) {
      throw new AppError(404, "not_found", "Leg not found");
    }

    const existingToday = await conn.query(
      `
      SELECT 1 FROM fare_observations
      WHERE leg_id = $1::uuid
        AND device_id = $2
        AND created_at >= (now() AT TIME ZONE 'Asia/Kolkata')::date AT TIME ZONE 'Asia/Kolkata'
      LIMIT 1
      `,
      [body.leg_id, deviceId],
    );
    if (existingToday.rows.length > 0) {
      res.json({ ok: true, id: null });
      return;
    }

    const reference = computeReference(leg);
    let status = "accepted";
    if (
      reference !== null &&
      (body.amount < SANITY_MIN_RATIO * reference || body.amount > SANITY_MAX_RATIO * reference)
    ) {
      status = "held";
    }

    const traveledAt = body.traveled_at || new Date();
    const contextObj = {};
    if (body.context) {
      for (const [k, v] of Object.entries(body.context)) {
        if (v !== null && v !== undefined) contextObj[k] = v;
      }
    }
    const weight = user
      ? computeSignedInWeight(Number(user.trust_score || 1.0))
      : WEIGHT_ANON_COMMUNITY;

    await conn.transaction(async (tx) => {
      await tx.query(
        `
        INSERT INTO fare_observations (
          leg_id, amount, fare_basis, vehicle_type, time_band,
          traveled_at, source, device_id, weight, status, context, user_id
        ) VALUES (
          $1, $2, $3, $4, $5, $6, 'community', $7, $8, $9, $10::jsonb, $11::uuid
        )
        `,
        [
          body.leg_id,
          body.amount,
          body.fare_basis,
          body.vehicle_type ?? null,
          body.time_band ?? null,
          traveledAt,
          deviceId,
          weight,
          status,
          JSON.stringify(contextObj),
          userId,
        ],
      );
    });

    res.json({ ok: true, id: null });
  }),
);
