import { Router } from "express";
import { AppError, parseUuidOrThrow, validateOrThrow } from "../core/errors.js";
import { requireUser } from "../core/security.js";
import { getDbFromRequest } from "../db/pool.js";
import { MePatchRequestSchema, SaveTripRequestSchema } from "../schemas/requests.js";
import { formatIso } from "./_mappers.js";
import { rowToUserProfile } from "./auth.js";

export const meRouter = Router();

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

meRouter.get(
  "/me",
  asyncHandler(async (req, res) => {
    const conn = getDbFromRequest(req);
    const user = await requireUser(req, conn);
    res.json(rowToUserProfile(user));
  }),
);

meRouter.patch(
  "/me",
  asyncHandler(async (req, res) => {
    const body = validateOrThrow(MePatchRequestSchema, req.body);
    const conn = getDbFromRequest(req);
    const user = await requireUser(req, conn);

    const hasDisplay = body.display_name !== undefined;
    const hasLang = body.language !== undefined;
    if (!hasDisplay && !hasLang) {
      res.json(rowToUserProfile(user));
      return;
    }

    const newDisplay = hasDisplay ? body.display_name : user.display_name;
    const newLang = hasLang ? body.language : user.language || "en";

    const updated = await conn.transaction(async (tx) => {
      const upd = await tx.query(
        `
        UPDATE users
        SET display_name = $1,
            language = $2
        WHERE id = $3::uuid
        RETURNING id::text AS id, google_sub, email, display_name, language,
                  role, trust_score, banned, consent_at
        `,
        [newDisplay, newLang, user.id],
      );
      return upd.rows[0];
    });

    res.json(rowToUserProfile(updated));
  }),
);

meRouter.delete(
  "/me",
  asyncHandler(async (req, res) => {
    const conn = getDbFromRequest(req);
    const user = await requireUser(req, conn);
    const uid = user.id;

    await conn.transaction(async (tx) => {
      await tx.query("UPDATE stops SET created_by = NULL WHERE created_by = $1::uuid", [uid]);
      await tx.query("UPDATE legs SET created_by = NULL WHERE created_by = $1::uuid", [uid]);
      await tx.query("UPDATE fare_observations SET user_id = NULL WHERE user_id = $1::uuid", [uid]);
      await tx.query("UPDATE trip_feedback SET user_id = NULL WHERE user_id = $1::uuid", [uid]);
      await tx.query("UPDATE reports SET user_id = NULL WHERE user_id = $1::uuid", [uid]);
      await tx.query("UPDATE audit_log SET user_id = NULL WHERE user_id = $1::uuid", [uid]);
      await tx.query("DELETE FROM saved_trips WHERE user_id = $1::uuid", [uid]);
      await tx.query("DELETE FROM users WHERE id = $1::uuid", [uid]);
    });

    res.json({ ok: true, id: null });
  }),
);

meRouter.get(
  "/me/trips",
  asyncHandler(async (req, res) => {
    const conn = getDbFromRequest(req);
    const user = await requireUser(req, conn);
    const result = await conn.query(
      `
      SELECT id::text AS id, journey, snapshot_hash, created_at
      FROM saved_trips
      WHERE user_id = $1::uuid
      ORDER BY created_at DESC
      `,
      [user.id],
    );
    res.json({
      trips: result.rows.map((r) => ({
        id: String(r.id),
        journey: { ...(r.journey || {}) },
        snapshot_hash: String(r.snapshot_hash),
        created_at: formatIso(r.created_at) || "",
      })),
    });
  }),
);

meRouter.post(
  "/me/trips",
  asyncHandler(async (req, res) => {
    const body = validateOrThrow(SaveTripRequestSchema, req.body);
    const conn = getDbFromRequest(req);
    const user = await requireUser(req, conn);

    const row = await conn.transaction(async (tx) => {
      const ins = await tx.query(
        `
        INSERT INTO saved_trips (user_id, journey, snapshot_hash)
        VALUES ($1::uuid, $2::jsonb, $3)
        ON CONFLICT (user_id, snapshot_hash) DO UPDATE
        SET journey = EXCLUDED.journey
        RETURNING id::text AS id, journey, snapshot_hash, created_at
        `,
        [user.id, JSON.stringify(body.journey), body.snapshot_hash],
      );
      return ins.rows[0];
    });

    res.json({
      id: String(row.id),
      journey: { ...(row.journey || {}) },
      snapshot_hash: String(row.snapshot_hash),
      created_at: formatIso(row.created_at) || "",
    });
  }),
);

meRouter.delete(
  "/me/trips/:tripId",
  asyncHandler(async (req, res) => {
    const tripId = parseUuidOrThrow(req.params.tripId, "trip_id");
    const conn = getDbFromRequest(req);
    const user = await requireUser(req, conn);

    const deleted = await conn.transaction(async (tx) => {
      const del = await tx.query(
        `
        DELETE FROM saved_trips
        WHERE id = $1::uuid AND user_id = $2::uuid
        RETURNING id::text AS id
        `,
        [tripId, user.id],
      );
      return del.rows[0] ?? null;
    });

    if (!deleted) {
      throw new AppError(404, "not_found", "Saved trip not found");
    }
    res.json({ ok: true, id: String(deleted.id) });
  }),
);
