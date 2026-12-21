import { Router } from "express";
import { AppError, validateOrThrow } from "../core/errors.js";
import { checkWriteLimits } from "../core/ratelimit.js";
import { getCurrentUser, requireDeviceId } from "../core/security.js";
import { getDbFromRequest } from "../db/pool.js";
import { TripFeedbackRequestSchema } from "../schemas/requests.js";

export const tripsRouter = Router();

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

tripsRouter.post(
  "/trips/feedback",
  asyncHandler(async (req, res) => {
    const deviceId = requireDeviceId(req);
    const body = validateOrThrow(TripFeedbackRequestSchema, req.body);
    const conn = getDbFromRequest(req);
    const user = await getCurrentUser(req, conn);

    if (body.hp.trim()) {
      res.json({ ok: true, id: null });
      return;
    }

    if (user && user.banned) {
      throw new AppError(403, "forbidden", "Account is suspended");
    }

    const userId = user ? String(user.id) : null;
    checkWriteLimits(req, deviceId, userId);

    const row = await conn.transaction(async (tx) => {
      const inserted = await tx.query(
        `
        INSERT INTO trip_feedback (
          search_id, journey_snapshot, actual_minutes, actual_cost,
          delay_minutes, rating, notes, device_id, user_id
        ) VALUES ($1, $2::jsonb, $3, $4, $5, $6, $7, $8, $9::uuid)
        RETURNING id::text AS id
        `,
        [
          body.search_id ?? null,
          JSON.stringify(body.journey_snapshot),
          body.actual_minutes ?? null,
          body.actual_cost ?? null,
          body.delay_minutes ?? null,
          body.rating ?? null,
          body.notes ?? null,
          deviceId,
          userId,
        ],
      );
      return inserted.rows[0] ?? null;
    });

    res.json({ ok: true, id: row ? String(row.id) : null });
  }),
);
