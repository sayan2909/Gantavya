import cors from "cors";
import express from "express";
import { createSettings } from "./core/config.js";
import { AppError, STATUS_CODES } from "./core/errors.js";
import { adminRouter } from "./routers/admin.js";
import { authRouter } from "./routers/auth.js";
import { faresRouter } from "./routers/fares.js";
import { internalRouter } from "./routers/internal.js";
import { journeysRouter } from "./routers/journeys.js";
import { legsRouter } from "./routers/legs.js";
import { meRouter } from "./routers/me.js";
import { placesRouter } from "./routers/places.js";
import { reportsRouter } from "./routers/reports.js";
import { stopsRouter } from "./routers/stops.js";
import { tripsRouter } from "./routers/trips.js";

/**
 * Create and configure the Express application.
 * @param {ReturnType<typeof createSettings>} [settings]
 */
export function createApp(settings = createSettings(), { registerDefaultNotFound = true } = {}) {
  const app = express();
  app.locals.settings = settings;
  app.set("trust proxy", true);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, false);
        const allowed = settings.corsOriginList;
        if (allowed.includes("*") || allowed.includes(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: false,
      methods: ["GET", "HEAD", "PUT", "PATCH", "POST", "DELETE", "OPTIONS"],
      optionsSuccessStatus: 200,
    }),
  );

  app.use(express.json({ limit: "2mb" }));

  const healthHandler = (_req, res) => {
    res.json({ ok: true, env: settings.appEnv });
  };
  app.get("/health", healthHandler);
  app.get("/api/v1/health", healthHandler);

  const api = express.Router();
  api.use(authRouter);
  api.use(meRouter);
  api.use(placesRouter);
  api.use(stopsRouter);
  api.use(legsRouter);
  api.use(journeysRouter);
  api.use(faresRouter);
  api.use(tripsRouter);
  api.use(reportsRouter);
  api.use(adminRouter);
  api.use(internalRouter);

  app.use("/api/v1", api);

  if (registerDefaultNotFound) {
    attachErrorHandlers(app);
  }

  return app;
}

export function attachErrorHandlers(app) {
  app.use((_req, _res, next) => {
    next(new AppError(404, "not_found", "Not Found"));
  });

  app.use((err, _req, res, _next) => {
    if (err instanceof AppError) {
      res.status(err.statusCode).json({
        error: {
          code: err.code || STATUS_CODES[err.statusCode] || `http_${err.statusCode}`,
          message: err.message || "Request failed",
        },
      });
      return;
    }

    if (err instanceof SyntaxError && "body" in err) {
      res.status(400).json({
        error: { code: "bad_request", message: "Invalid JSON payload" },
      });
      return;
    }

    res.status(500).json({
      error: { code: "internal_error", message: "Internal server error" },
    });
  });
}
