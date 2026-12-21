import { Router } from "express";
import { AppError, validateOrThrow } from "../core/errors.js";
import { checkWriteLimits } from "../core/ratelimit.js";
import {
  getCurrentUser,
  requireDeviceId,
  verifyTurnstileIfConfigured,
} from "../core/security.js";
import { getDbFromRequest } from "../db/pool.js";
import { ReportRequestSchema } from "../schemas/requests.js";

export const reportsRouter = Router();

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

reportsRouter.post(
  "/reports",
  asyncHandler(async (req, res) => {
    const deviceId = requireDeviceId(req);
    const body = validateOrThrow(ReportRequestSchema, req.body);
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

    const row = await conn.transaction(async (tx) => {
      const inserted = await tx.query(
        `
        INSERT INTO reports (kind, target_type, target_id, note, device_id, status, user_id)
        VALUES ($1, $2, $3, $4, $5, 'open', $6::uuid)
        RETURNING id::text AS id
        `,
        [
          body.kind,
          body.target_type ?? null,
          body.target_id ?? null,
          body.note,
          deviceId,
          userId,
        ],
      );
      return inserted.rows[0] ?? null;
    });

    res.json({ ok: true, id: row ? String(row.id) : null });
  }),
);
