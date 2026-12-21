import { Router } from "express";
import { z } from "zod";
import { validateOrThrow } from "../core/errors.js";
import { getDbFromRequest } from "../db/pool.js";
import { LangSchema } from "../schemas/requests.js";
import { autocompletePlaces, reverseGeocodePlace } from "../services/geocoding.js";

export const placesRouter = Router();

const AutocompleteQuerySchema = z.object({
  q: z.string().max(120).default(""),
  lang: LangSchema.default("en"),
});

const ReverseQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  lang: LangSchema.default("en"),
});

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

placesRouter.get(
  "/places/autocomplete",
  asyncHandler(async (req, res) => {
    const query = validateOrThrow(AutocompleteQuerySchema, req.query);
    const conn = getDbFromRequest(req);
    const photonUrl = req.app.locals.settings?.photonUrl || "";
    const results = await autocompletePlaces(conn, {
      query: query.q,
      lang: query.lang,
      photonUrl,
    });
    res.json({ results });
  }),
);

placesRouter.get(
  "/places/reverse",
  asyncHandler(async (req, res) => {
    const query = validateOrThrow(ReverseQuerySchema, req.query);
    const conn = getDbFromRequest(req);
    const photonUrl = req.app.locals.settings?.photonUrl || "";
    const result = await reverseGeocodePlace(conn, {
      lat: query.lat,
      lng: query.lng,
      lang: query.lang,
      photonUrl,
    });
    res.json(result);
  }),
);
