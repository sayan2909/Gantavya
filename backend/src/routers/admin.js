import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { AppError, parseUuidOrThrow, validateOrThrow } from "../core/errors.js";
import { requireModeratorOrAdmin } from "../core/security.js";
import { getDbFromRequest } from "../db/pool.js";
import {
  LegPatchRequestSchema,
  ResolveReportRequestSchema,
  StopPatchRequestSchema,
} from "../schemas/requests.js";
import { recomputeLeg } from "../services/fares.js";
import { buildSearchText, importCsvText } from "../services/imports.js";
import { formatIso } from "./_mappers.js";
import { rebuildCachedGraph } from "./journeys.js";

export const adminRouter = Router();

const upload = multer({ storage: multer.memoryStorage() });
const ImportKindSchema = z.enum(["stops", "legs", "fares", "route_pages"]);

export const CSV_TEMPLATES = {
  stops:
    "name,name_bn,aliases,type,lat,lng,landmark_hint,landmark_hint_bn," +
    "photo_urls,parent_name,zone,region_code,last_verified_at\n",
  legs:
    "from_name,to_name,mode,operator,vehicle_type,fare_basis,fare_type," +
    "official_fare,seed_fare_low,seed_fare_high,typical_minutes,distance_km," +
    "reliability,directions_en,directions_bn,schedule_type,interval_min," +
    "first,last,reverse,notes,last_verified_at\n",
  fares:
    "from_name,to_name,mode,amount,fare_basis,time_band," +
    "traveled_at,vehicle_type,waited_min\n",
  route_pages: "slug,from_name,to_name,title,title_bn,intro,intro_bn\n",
};

const STOP_UPDATE_COLUMNS = [
  "name",
  "name_bn",
  "aliases",
  "search_text",
  "type",
  "landmark_hint",
  "landmark_hint_bn",
  "photo_urls",
  "status",
];

const LEG_UPDATE_COLUMNS = [
  "operator",
  "vehicle_type",
  "fare_basis",
  "fare_type",
  "official_fare",
  "seed_fare_low",
  "seed_fare_high",
  "typical_minutes",
  "distance_km",
  "reliability",
  "notes",
  "status",
];

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export async function writeAuditLog(
  conn,
  { actor, action, targetType, targetId, before, after },
) {
  await conn.query(
    `
    INSERT INTO audit_log (actor, action, target_type, target_id, before, after, user_id)
    VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::uuid)
    `,
    [
      actor.label,
      action,
      targetType,
      targetId,
      before !== null && before !== undefined ? JSON.stringify(before) : null,
      after !== null && after !== undefined ? JSON.stringify(after) : null,
      actor.userId,
    ],
  );
}

adminRouter.get(
  "/admin/queue",
  asyncHandler(async (req, res) => {
    const conn = getDbFromRequest(req);
    await requireModeratorOrAdmin(req, conn);

    const heldRes = await conn.query(
      `
      SELECT
        fo.id::text AS id,
        fo.leg_id::text AS leg_id,
        fs.name AS from_name,
        ts.name AS to_name,
        l.mode,
        fo.amount,
        fo.fare_basis,
        fo.time_band,
        fo.traveled_at,
        fo.device_id,
        fo.created_at
      FROM fare_observations fo
      JOIN legs l ON l.id = fo.leg_id
      JOIN stops fs ON fs.id = l.from_stop
      JOIN stops ts ON ts.id = l.to_stop
      WHERE fo.status = 'held'
      ORDER BY fo.created_at ASC
      `,
    );

    const reportRes = await conn.query(
      `
      SELECT
        id::text AS id,
        kind,
        target_type,
        target_id::text AS target_id,
        note,
        device_id,
        status,
        created_at
      FROM reports
      WHERE status = 'open'
      ORDER BY created_at ASC
      `,
    );

    res.json({
      held_fares: heldRes.rows.map((r) => ({
        id: String(r.id),
        leg_id: String(r.leg_id),
        from_name: r.from_name ?? null,
        to_name: r.to_name ?? null,
        mode: r.mode ?? null,
        amount: Number(r.amount),
        fare_basis: r.fare_basis,
        time_band: r.time_band ?? null,
        traveled_at: formatIso(r.traveled_at) || "",
        device_id: r.device_id ?? null,
        created_at: formatIso(r.created_at) || "",
      })),
      open_reports: reportRes.rows.map((r) => ({
        id: String(r.id),
        kind: String(r.kind),
        target_type: r.target_type ?? null,
        target_id: r.target_id ? String(r.target_id) : null,
        note: r.note ?? null,
        device_id: r.device_id ?? null,
        status: String(r.status),
        created_at: formatIso(r.created_at) || "",
      })),
    });
  }),
);

async function moderateFare(conn, { fareId, newStatus, actor }) {
  const beforeRes = await conn.query(
    `
    SELECT id::text AS id, leg_id::text AS leg_id, amount, status
    FROM fare_observations
    WHERE id = $1::uuid
    `,
    [fareId],
  );
  const before = beforeRes.rows[0];
  if (!before) {
    throw new AppError(404, "not_found", "Fare observation not found");
  }

  const after = { ...before, status: newStatus };
  await conn.transaction(async (tx) => {
    await tx.query("UPDATE fare_observations SET status = $1 WHERE id = $2::uuid", [
      newStatus,
      fareId,
    ]);
    await writeAuditLog(tx, {
      actor,
      action: `fare_${newStatus}`,
      targetType: "fare_observation",
      targetId: fareId,
      before,
      after,
    });
  });

  return [String(before.leg_id), after];
}

adminRouter.post(
  "/admin/fares/:fareId/accept",
  asyncHandler(async (req, res) => {
    const fareId = parseUuidOrThrow(req.params.fareId, "fare_id");
    const conn = getDbFromRequest(req);
    const actor = await requireModeratorOrAdmin(req, conn);

    const [legId] = await moderateFare(conn, { fareId, newStatus: "accepted", actor });
    const summary = await recomputeLeg(conn, legId);
    await rebuildCachedGraph(req.app, conn);

    res.json({ ok: true, id: fareId, status: "accepted", extra: summary });
  }),
);

adminRouter.post(
  "/admin/fares/:fareId/reject",
  asyncHandler(async (req, res) => {
    const fareId = parseUuidOrThrow(req.params.fareId, "fare_id");
    const conn = getDbFromRequest(req);
    const actor = await requireModeratorOrAdmin(req, conn);

    await moderateFare(conn, { fareId, newStatus: "rejected", actor });
    res.json({ ok: true, id: fareId, status: "rejected", extra: {} });
  }),
);

adminRouter.post(
  "/admin/reports/:reportId/resolve",
  asyncHandler(async (req, res) => {
    const reportId = parseUuidOrThrow(req.params.reportId, "report_id");
    const conn = getDbFromRequest(req);
    const actor = await requireModeratorOrAdmin(req, conn);

    const body =
      req.body && Object.keys(req.body).length > 0
        ? validateOrThrow(ResolveReportRequestSchema, req.body)
        : { status: "resolved" };
    const newStatus = body.status;

    const beforeRes = await conn.query(
      "SELECT id::text AS id, kind, status FROM reports WHERE id = $1::uuid",
      [reportId],
    );
    const before = beforeRes.rows[0];
    if (!before) {
      throw new AppError(404, "not_found", "Report not found");
    }

    const after = { ...before, status: newStatus };
    await conn.transaction(async (tx) => {
      await tx.query("UPDATE reports SET status = $1 WHERE id = $2::uuid", [newStatus, reportId]);
      await writeAuditLog(tx, {
        actor,
        action: "report_resolve",
        targetType: "report",
        targetId: reportId,
        before,
        after,
      });
    });

    res.json({ ok: true, id: reportId, status: newStatus, extra: {} });
  }),
);

adminRouter.patch(
  "/admin/stops/:stopId",
  asyncHandler(async (req, res) => {
    const stopId = parseUuidOrThrow(req.params.stopId, "stop_id");
    const body = validateOrThrow(StopPatchRequestSchema, req.body);
    const conn = getDbFromRequest(req);
    const actor = await requireModeratorOrAdmin(req, conn);

    const beforeRes = await conn.query(
      `
      SELECT id::text AS id, name, name_bn, aliases, type,
             landmark_hint, landmark_hint_bn, photo_urls, status
      FROM stops
      WHERE id = $1::uuid
      `,
      [stopId],
    );
    const before = beforeRes.rows[0];
    if (!before) {
      throw new AppError(404, "not_found", "Stop not found");
    }

    const updates = {};
    for (const [k, v] of Object.entries(body)) {
      if (v !== undefined) updates[k] = v;
    }

    if (Object.keys(updates).length > 0) {
      const mergedName = String(updates.name ?? before.name);
      const mergedNameBn = "name_bn" in updates ? updates.name_bn : before.name_bn;
      const mergedAliases = [...(updates.aliases ?? before.aliases ?? [])];
      if ("name" in updates || "name_bn" in updates || "aliases" in updates) {
        updates.search_text = buildSearchText(mergedName, mergedNameBn, mergedAliases);
      }

      const assignments = [];
      const values = [];
      for (const col of STOP_UPDATE_COLUMNS) {
        if (col in updates) {
          values.push(updates[col]);
          assignments.push(`${col} = $${values.length}`);
        }
      }

      if (assignments.length > 0) {
        const after = { ...before, ...updates };
        values.push(stopId);
        await conn.transaction(async (tx) => {
          await tx.query(
            `UPDATE stops SET ${assignments.join(", ")} WHERE id = $${values.length}::uuid`,
            values,
          );
          await writeAuditLog(tx, {
            actor,
            action: "stop_patch",
            targetType: "stop",
            targetId: stopId,
            before,
            after,
          });
        });
        await rebuildCachedGraph(req.app, conn);
      }
    }

    res.json({ ok: true, id: stopId, status: null, extra: {} });
  }),
);

adminRouter.patch(
  "/admin/legs/:legId",
  asyncHandler(async (req, res) => {
    const legId = parseUuidOrThrow(req.params.legId, "leg_id");
    const body = validateOrThrow(LegPatchRequestSchema, req.body);
    const conn = getDbFromRequest(req);
    const actor = await requireModeratorOrAdmin(req, conn);

    const beforeRes = await conn.query(
      `
      SELECT id::text AS id, operator, vehicle_type, fare_basis, fare_type,
             official_fare, seed_fare_low, seed_fare_high, typical_minutes,
             distance_km, reliability, notes, status
      FROM legs
      WHERE id = $1::uuid
      `,
      [legId],
    );
    const before = beforeRes.rows[0];
    if (!before) {
      throw new AppError(404, "not_found", "Leg not found");
    }

    const updates = {};
    for (const [k, v] of Object.entries(body)) {
      if (v !== undefined) updates[k] = v;
    }

    if (Object.keys(updates).length > 0) {
      const assignments = [];
      const values = [];
      for (const col of LEG_UPDATE_COLUMNS) {
        if (col in updates) {
          values.push(updates[col]);
          assignments.push(`${col} = $${values.length}`);
        }
      }

      if (assignments.length > 0) {
        assignments.push("updated_at = now()");
        const after = { ...before, ...updates };
        values.push(legId);
        await conn.transaction(async (tx) => {
          await tx.query(
            `UPDATE legs SET ${assignments.join(", ")} WHERE id = $${values.length}::uuid`,
            values,
          );
          await writeAuditLog(tx, {
            actor,
            action: "leg_patch",
            targetType: "leg",
            targetId: legId,
            before,
            after,
          });
        });
        await rebuildCachedGraph(req.app, conn);
      }
    }

    res.json({ ok: true, id: legId, status: null, extra: {} });
  }),
);

adminRouter.post(
  "/admin/import",
  upload.single("file"),
  asyncHandler(async (req, res) => {
    const conn = getDbFromRequest(req);
    const actor = await requireModeratorOrAdmin(req, conn);
    const kind = validateOrThrow(ImportKindSchema, req.query.kind);

    if (!req.file) {
      throw new AppError(422, "validation_error", "file is required");
    }

    const csvText = req.file.buffer.toString("utf8").replace(/^\uFEFF/, "");
    const report = await importCsvText(conn, kind, csvText);

    await conn.transaction(async (tx) => {
      await writeAuditLog(tx, {
        actor,
        action: "admin_import",
        targetType: kind,
        targetId: null,
        before: null,
        after: {
          kind,
          total_rows: report.total_rows,
          imported: report.imported,
          skipped_duplicates: report.skipped_duplicates,
          errors: report.errors.length,
        },
      });
    });

    if (kind === "stops" || kind === "legs") {
      await rebuildCachedGraph(req.app, conn);
    }

    res.json({
      kind: report.kind,
      total_rows: report.total_rows,
      imported: report.imported,
      skipped_duplicates: report.skipped_duplicates,
      errors: report.errors,
    });
  }),
);

adminRouter.get(
  "/admin/import/template/:kind",
  asyncHandler(async (req, res) => {
    const conn = getDbFromRequest(req);
    await requireModeratorOrAdmin(req, conn);
    const kind = validateOrThrow(ImportKindSchema, req.params.kind);

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${kind}.csv"`);
    res.send(CSV_TEMPLATES[kind]);
  }),
);

async function moderateEntity(req, conn, { table, entityId, newStatus, actor, rebuild = false }) {
  const beforeRes = await conn.query(
    `SELECT id::text AS id, status FROM ${table} WHERE id = $1::uuid`,
    [entityId],
  );
  const before = beforeRes.rows[0];
  const singular = table.slice(0, -1);
  if (!before) {
    throw new AppError(
      404,
      "not_found",
      `${singular[0].toUpperCase()}${singular.slice(1)} not found`,
    );
  }

  const after = { ...before, status: newStatus };
  await conn.transaction(async (tx) => {
    await tx.query(`UPDATE ${table} SET status = $1 WHERE id = $2::uuid`, [newStatus, entityId]);
    await writeAuditLog(tx, {
      actor,
      action: `${singular}_${newStatus}`,
      targetType: singular,
      targetId: entityId,
      before,
      after,
    });
  });

  if (rebuild && newStatus === "verified") {
    await rebuildCachedGraph(req.app, conn);
  }

  return { ok: true, id: entityId, status: newStatus, extra: {} };
}

adminRouter.post(
  "/admin/stops/:stopId/verify",
  asyncHandler(async (req, res) => {
    const stopId = parseUuidOrThrow(req.params.stopId, "stop_id");
    const conn = getDbFromRequest(req);
    const actor = await requireModeratorOrAdmin(req, conn);
    res.json(
      await moderateEntity(req, conn, {
        table: "stops",
        entityId: stopId,
        newStatus: "verified",
        actor,
        rebuild: true,
      }),
    );
  }),
);

adminRouter.post(
  "/admin/stops/:stopId/reject",
  asyncHandler(async (req, res) => {
    const stopId = parseUuidOrThrow(req.params.stopId, "stop_id");
    const conn = getDbFromRequest(req);
    const actor = await requireModeratorOrAdmin(req, conn);
    res.json(
      await moderateEntity(req, conn, {
        table: "stops",
        entityId: stopId,
        newStatus: "rejected",
        actor,
      }),
    );
  }),
);

adminRouter.post(
  "/admin/legs/:legId/verify",
  asyncHandler(async (req, res) => {
    const legId = parseUuidOrThrow(req.params.legId, "leg_id");
    const conn = getDbFromRequest(req);
    const actor = await requireModeratorOrAdmin(req, conn);
    res.json(
      await moderateEntity(req, conn, {
        table: "legs",
        entityId: legId,
        newStatus: "verified",
        actor,
        rebuild: true,
      }),
    );
  }),
);

adminRouter.post(
  "/admin/legs/:legId/reject",
  asyncHandler(async (req, res) => {
    const legId = parseUuidOrThrow(req.params.legId, "leg_id");
    const conn = getDbFromRequest(req);
    const actor = await requireModeratorOrAdmin(req, conn);
    res.json(
      await moderateEntity(req, conn, {
        table: "legs",
        entityId: legId,
        newStatus: "rejected",
        actor,
      }),
    );
  }),
);

adminRouter.post(
  "/admin/users/:userId/ban",
  asyncHandler(async (req, res) => {
    const userId = parseUuidOrThrow(req.params.userId, "user_id");
    const conn = getDbFromRequest(req);
    const actor = await requireModeratorOrAdmin(req, conn);

    const beforeRes = await conn.query(
      "SELECT id::text AS id, email, banned FROM users WHERE id = $1::uuid",
      [userId],
    );
    const before = beforeRes.rows[0];
    if (!before) {
      throw new AppError(404, "not_found", "User not found");
    }

    const after = { ...before, banned: true };
    await conn.transaction(async (tx) => {
      await tx.query("UPDATE users SET banned = true WHERE id = $1::uuid", [userId]);
      await writeAuditLog(tx, {
        actor,
        action: "user_ban",
        targetType: "user",
        targetId: userId,
        before,
        after,
      });
    });

    res.json({ ok: true, id: userId, status: "banned", extra: {} });
  }),
);
