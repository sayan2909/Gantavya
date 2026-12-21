import { z } from "zod";

export const LangSchema = z.enum(["en", "bn"]);
export const FareBasisSchema = z.enum(["per_person", "per_vehicle"]);
export const FareTypeSchema = z.enum([
  "fixed",
  "metered",
  "tariff_card",
  "negotiated",
  "app_estimate",
]);
export const PreferenceSchema = z.enum(["cheapest", "fastest", "comfortable"]);
export const TimeBandSchema = z.enum(["morning", "day", "evening", "night"]);
export const ReportKindSchema = z.enum(["wrong_info", "fare_change", "missing_stop", "other"]);

export const CoordPointSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export const StopPointSchema = z.object({
  stop_id: z.string().min(1),
});

export const EndpointInputSchema = z.union([CoordPointSchema, StopPointSchema]);

export const SearchRequestSchema = z.object({
  origin: EndpointInputSchema,
  destination: EndpointInputSchema,
  depart_at: z.string().nullable().optional(),
  preference: PreferenceSchema.default("cheapest"),
  group_size: z
    .union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)])
    .default(1),
  max_transfers: z.number().int().min(0).max(6).default(3),
  avoid_modes: z.array(z.string()).default([]),
  lang: LangSchema.default("en"),
});

export const FareContextInputSchema = z.object({
  waited_min: z.number().int().min(0).max(240).nullable().optional(),
  luggage: z.boolean().nullable().optional(),
  rain: z.boolean().nullable().optional(),
  festival: z.boolean().nullable().optional(),
});

export const FareReportRequestSchema = z.object({
  leg_id: z.string().uuid(),
  amount: z.number().gt(0).lte(20000),
  fare_basis: FareBasisSchema,
  time_band: TimeBandSchema.nullable().optional(),
  vehicle_type: z.string().max(64).nullable().optional(),
  traveled_at: z
    .string()
    .datetime({ offset: true })
    .or(z.string().min(10))
    .transform((v) => {
      const dt = new Date(v);
      if (Number.isNaN(dt.getTime())) {
        throw new Error("Invalid datetime");
      }
      return dt;
    })
    .nullable()
    .optional(),
  context: FareContextInputSchema.nullable().optional(),
  hp: z.string().default(""),
  turnstile_token: z.string().nullable().optional(),
});

export const TripFeedbackRequestSchema = z.object({
  search_id: z.string().max(64).nullable().optional(),
  journey_snapshot: z.record(z.unknown()),
  actual_minutes: z.number().int().min(1).max(1440).nullable().optional(),
  actual_cost: z.number().min(0).max(20000).nullable().optional(),
  delay_minutes: z.number().int().min(-60).max(600).nullable().optional(),
  rating: z.number().int().min(1).max(5).nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
  hp: z.string().default(""),
});

export const ReportRequestSchema = z.object({
  kind: ReportKindSchema,
  target_type: z.string().max(32).nullable().optional(),
  target_id: z.string().uuid().nullable().optional(),
  note: z.string().min(1).max(2000),
  hp: z.string().default(""),
  turnstile_token: z.string().nullable().optional(),
});

export const ShareJourneyRequestSchema = z.object({
  journey_snapshot: z.record(z.unknown()).nullable().optional(),
  search_id: z.string().nullable().optional(),
  journey_id: z.string().nullable().optional(),
});

export const EmailOtpRequestSchema = z.object({
  email: z
    .string()
    .min(3)
    .max(254)
    .transform((v) => v.trim().toLowerCase())
    .refine((v) => {
      const atIdx = v.indexOf("@");
      return atIdx > 0 && v.slice(atIdx + 1).includes(".");
    }, "Invalid email address"),
  consent: z.boolean().default(false),
  turnstile_token: z.string().nullable().optional(),
});

export const EmailOtpVerifyRequestSchema = z.object({
  email: z
    .string()
    .min(3)
    .max(254)
    .transform((v) => v.trim().toLowerCase()),
  code: z.string().regex(/^\d{6}$/, "Code must be 6 digits"),
  consent: z.boolean().default(false),
});

export const GoogleAuthRequestSchema = z.object({
  id_token: z.string().min(10),
  consent: z.boolean().default(false),
});

export const RefreshTokenRequestSchema = z.object({
  refresh_token: z.string().min(10),
});

export const MePatchRequestSchema = z.object({
  display_name: z.string().max(100).nullable().optional(),
  language: LangSchema.nullable().optional(),
});

export const SaveTripRequestSchema = z.object({
  journey: z.record(z.unknown()),
  snapshot_hash: z.string().min(4).max(128),
});

export const SuggestStopRequestSchema = z.object({
  name: z.string().min(2).max(120),
  name_bn: z.string().max(120).nullable().optional(),
  aliases: z.array(z.string()).default([]),
  type: z.string().min(2).max(40),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  landmark_hint: z.string().max(240).nullable().optional(),
  landmark_hint_bn: z.string().max(240).nullable().optional(),
  zone: z.string().default("kolkata"),
  region_code: z.string().default("WB"),
  turnstile_token: z.string().nullable().optional(),
});

export const SuggestLegRequestSchema = z.object({
  from_stop: z.string().uuid(),
  to_stop: z.string().uuid(),
  mode: z.string().min(2).max(32),
  operator: z.string().max(120).nullable().optional(),
  vehicle_type: z.string().max(64).nullable().optional(),
  fare_basis: FareBasisSchema.default("per_person"),
  fare_type: FareTypeSchema.default("negotiated"),
  seed_fare_low: z.number().min(0).max(20000).nullable().optional(),
  seed_fare_high: z.number().min(0).max(20000).nullable().optional(),
  typical_minutes: z.number().int().min(1).max(1440),
  notes: z.string().max(500).nullable().optional(),
  turnstile_token: z.string().nullable().optional(),
});

export const ResolveReportRequestSchema = z.object({
  status: z.enum(["resolved", "dismissed"]).default("resolved"),
});

export const StopPatchRequestSchema = z.object({
  name: z.string().min(1).nullable().optional(),
  name_bn: z.string().nullable().optional(),
  aliases: z.array(z.string()).nullable().optional(),
  type: z.string().nullable().optional(),
  landmark_hint: z.string().nullable().optional(),
  landmark_hint_bn: z.string().nullable().optional(),
  photo_urls: z.array(z.string()).nullable().optional(),
  status: z.enum(["pending", "verified", "rejected"]).nullable().optional(),
});

export const LegPatchRequestSchema = z.object({
  operator: z.string().nullable().optional(),
  vehicle_type: z.string().nullable().optional(),
  fare_basis: FareBasisSchema.nullable().optional(),
  fare_type: FareTypeSchema.nullable().optional(),
  official_fare: z.number().min(0).nullable().optional(),
  seed_fare_low: z.number().min(0).nullable().optional(),
  seed_fare_high: z.number().min(0).nullable().optional(),
  typical_minutes: z.number().int().min(1).nullable().optional(),
  distance_km: z.number().min(0).nullable().optional(),
  reliability: z.number().min(0).max(1).nullable().optional(),
  notes: z.string().nullable().optional(),
  status: z.enum(["pending", "verified", "rejected"]).nullable().optional(),
});
