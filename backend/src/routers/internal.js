import { Router } from "express";
import { AppError } from "../core/errors.js";
import { timingSafeEqualStr } from "../core/security.js";
import { getDbFromRequest } from "../db/pool.js";
import { recomputeAll } from "../services/fares.js";
import { rebuildCachedGraph } from "./journeys.js";

export const internalRouter = Router();

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

internalRouter.post(
  "/internal/recompute",
  asyncHandler(async (req, res) => {
    const expected = req.app.locals.settings?.internalJobToken || "";
    const provided = req.get("x-internal-token") || "";
    if (!expected || !provided || !timingSafeEqualStr(provided, expected)) {
      throw new AppError(401, "unauthorized", "Invalid internal token");
    }

    const conn = getDbFromRequest(req);
    const summary = await recomputeAll(conn);
    await rebuildCachedGraph(req.app, conn);

    res.json({ ok: true, ...summary });
  }),
);
