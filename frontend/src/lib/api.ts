import { z } from "zod";
import { env } from "@/lib/env";

export const ConfidenceSchema = z.enum([
  "official",
  "unverified",
  "early",
  "good",
  "strong",
]);
export type Confidence = z.infer<typeof ConfidenceSchema>;

export const StopRefSchema = z.object({
  id: z.string().nullable(),
  name: z.string(),
  name_bn: z.string().nullable(),
  lat: z.number(),
  lng: z.number(),
  landmark_hint: z.string().nullable(),
});
export type StopRef = z.infer<typeof StopRefSchema>;

export const EndpointSchema = z.union([
  z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }),
  z.object({ stop_id: z.string().min(1) }),
]);

export const SearchRequestSchema = z.object({
  origin: EndpointSchema,
  destination: EndpointSchema,
  depart_at: z.string().optional(),
  preference: z.enum(["cheapest", "fastest", "comfortable"]),
  group_size: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  max_transfers: z.number().int().min(0).max(6).optional(),
  avoid_modes: z.array(z.string()).optional(),
  lang: z.enum(["en", "bn"]),
});
export type SearchRequest = z.infer<typeof SearchRequestSchema>;

export const LegFareSchema = z.object({
  median: z.number().nullable(),
  low: z.number().nullable(),
  high: z.number().nullable(),
  basis: z.enum(["per_person", "per_vehicle"]),
  type: z.string(),
  confidence: ConfidenceSchema,
  n_reports: z.number().int(),
  possible_change: z.boolean(),
  last_verified_at: z.string().nullable(),
});
export type LegFare = z.infer<typeof LegFareSchema>;

export const JourneyLegSchema = z.object({
  leg_id: z.string().nullable(),
  mode: z.string(),
  from: StopRefSchema,
  to: StopRefSchema,
  minutes: z.number().int(),
  wait_minutes: z.number().int(),
  fare: LegFareSchema.nullable(),
  schedule_note: z.string().nullable(),
  directions: z.array(z.string()),
  photo_url: z.string().nullable(),
});
export type JourneyLeg = z.infer<typeof JourneyLegSchema>;

export const JourneyFareSchema = z.object({
  ticket_total: z.number().nullable(),
  true_cost: z.number().nullable(),
  low: z.number().nullable(),
  high: z.number().nullable(),
  confidence: ConfidenceSchema,
});

export const BookingLinkSchema = z.object({
  kind: z.string(),
  label: z.string(),
  url: z.string(),
});

export const JourneySchema = z.object({
  id: z.string(),
  label: z.enum(["Cheapest", "Fastest", "Best overall"]).nullable(),
  tier: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  total_minutes: z.number().int(),
  wait_minutes: z.number().int(),
  transfers: z.number().int(),
  fare: JourneyFareSchema,
  reliability: z.number(),
  legs: z.array(JourneyLegSchema),
  booking_links: z.array(BookingLinkSchema),
  notice: z.string().nullable(),
});
export type Journey = z.infer<typeof JourneySchema>;

export const SearchResponseSchema = z.object({
  search_id: z.string(),
  journeys: z.array(JourneySchema),
  notice: z.string().nullable(),
});
export type SearchResponse = z.infer<typeof SearchResponseSchema>;

export const AutocompleteItemSchema = z.object({
  kind: z.enum(["stop", "place"]),
  id: z.string().nullable(),
  name: z.string(),
  name_bn: z.string().nullable(),
  lat: z.number(),
  lng: z.number(),
  type: z.string().nullable().optional(),
  landmark_hint: z.string().nullable().optional(),
  subtitle: z.string().nullable().optional(),
});
export type AutocompleteItem = z.infer<typeof AutocompleteItemSchema>;

export const AutocompleteResponseSchema = z.object({
  results: z.array(AutocompleteItemSchema),
});

export const ReversePlaceResponseSchema = z.object({
  name: z.string(),
  name_bn: z.string().nullable().optional(),
  subtitle: z.string().nullable().optional(),
  stop_id: z.string().nullable().optional(),
  lat: z.number(),
  lng: z.number(),
});
export type ReversePlaceResponse = z.infer<typeof ReversePlaceResponseSchema>;

export const NearStopSchema = z.object({
  id: z.string(),
  name: z.string(),
  name_bn: z.string().nullable(),
  type: z.string(),
  lat: z.number(),
  lng: z.number(),
  distance_m: z.number(),
  landmark_hint: z.string().nullable(),
  photo_urls: z.array(z.string()),
  zone: z.string(),
  region_code: z.string(),
  last_verified_at: z.string().nullable(),
});

export const StopsNearResponseSchema = z.object({
  stops: z.array(NearStopSchema),
});

export const FareObservationItemSchema = z.object({
  id: z.string(),
  leg_id: z.string(),
  amount: z.number(),
  fare_basis: z.enum(["per_person", "per_vehicle"]),
  vehicle_type: z.string().nullable(),
  time_band: z.string().nullable(),
  traveled_at: z.string(),
  source: z.string(),
});

export const LegScheduleInfoSchema = z.object({
  schedule_type: z.string(),
  params: z.record(z.unknown()),
});

export const StopOutgoingLegSchema = z.object({
  id: z.string(),
  mode: z.string(),
  operator: z.string().nullable(),
  vehicle_type: z.string().nullable(),
  typical_minutes: z.number().int(),
  distance_km: z.number().nullable(),
  reliability: z.number(),
  to_stop: StopRefSchema,
  fare: LegFareSchema.nullable(),
  schedule: LegScheduleInfoSchema.nullable(),
});

export const StopDetailSchema = z.object({
  id: z.string(),
  name: z.string(),
  name_bn: z.string().nullable(),
  aliases: z.array(z.string()),
  type: z.string(),
  lat: z.number(),
  lng: z.number(),
  landmark_hint: z.string().nullable(),
  landmark_hint_bn: z.string().nullable(),
  photo_urls: z.array(z.string()),
  zone: z.string(),
  region_code: z.string(),
  last_verified_at: z.string().nullable(),
  outgoing_legs: z.array(StopOutgoingLegSchema),
  recent_fares: z.array(FareObservationItemSchema),
});
export type StopDetail = z.infer<typeof StopDetailSchema>;

export const HubItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  name_bn: z.string().nullable(),
  type: z.string(),
  lat: z.number(),
  lng: z.number(),
  landmark_hint: z.string().nullable(),
  photo_urls: z.array(z.string()),
  zone: z.string(),
  outgoing_leg_count: z.number().int(),
});

export const HubsResponseSchema = z.object({
  hubs: z.array(HubItemSchema),
});

export const CoverageModeRangeSchema = z.object({
  mode: z.string(),
  leg_count: z.number().int(),
  min_fare: z.number().nullable(),
  max_fare: z.number().nullable(),
});

export const CoverageResponseSchema = z.object({
  zone: z.string(),
  stops_count: z.number().int(),
  legs_count: z.number().int(),
  fare_observations_count: z.number().int(),
  route_pages_count: z.number().int(),
  confidence_mix: z.record(ConfidenceSchema, z.number().int()),
  mode_ranges: z.array(CoverageModeRangeSchema).optional(),
});

export const OkResponseSchema = z.object({
  ok: z.boolean(),
  id: z.string().nullable().optional(),
});

export const UserProfileSchema = z.object({
  id: z.string(),
  email: z.string(),
  display_name: z.string().nullable(),
  language: z.enum(["en", "bn"]),
  role: z.enum(["user", "moderator", "admin"]),
  trust_score: z.number(),
  banned: z.boolean(),
  consent_at: z.string().nullable(),
});
export type UserProfile = z.infer<typeof UserProfileSchema>;

export const AuthTokensResponseSchema = z.object({
  access_token: z.string(),
  refresh_token: z.string(),
  token_type: z.literal("bearer"),
  expires_in: z.number().int(),
  user: UserProfileSchema,
});
export type AuthTokensResponse = z.infer<typeof AuthTokensResponseSchema>;

export const SavedTripItemSchema = z.object({
  id: z.string(),
  journey: JourneySchema,
  snapshot_hash: z.string(),
  created_at: z.string(),
});
export type SavedTripItem = z.infer<typeof SavedTripItemSchema>;

export const SavedTripsResponseSchema = z.object({
  trips: z.array(SavedTripItemSchema),
});

export const HeldFareItemSchema = z.object({
  id: z.string(),
  leg_id: z.string(),
  from_name: z.string().nullable().optional(),
  to_name: z.string().nullable().optional(),
  mode: z.string().nullable().optional(),
  amount: z.number(),
  fare_basis: z.enum(["per_person", "per_vehicle"]),
  time_band: z.string().nullable().optional(),
  traveled_at: z.string(),
  device_id: z.string().nullable().optional(),
  created_at: z.string(),
});

export const OpenReportItemSchema = z.object({
  id: z.string(),
  kind: z.string(),
  target_type: z.string().nullable().optional(),
  target_id: z.string().nullable().optional(),
  note: z.string().nullable().optional(),
  device_id: z.string().nullable().optional(),
  status: z.string(),
  created_at: z.string(),
});

export const AdminQueueResponseSchema = z.object({
  held_fares: z.array(HeldFareItemSchema),
  open_reports: z.array(OpenReportItemSchema),
});
export type AdminQueueResponse = z.infer<typeof AdminQueueResponseSchema>;

export const AdminActionResponseSchema = z.object({
  ok: z.boolean(),
  id: z.string(),
  status: z.string().nullable().optional(),
});

export const AdminImportResponseSchema = z.object({
  kind: z.string(),
  total_rows: z.number().int(),
  imported: z.number().int(),
  skipped_duplicates: z.number().int(),
  errors: z.array(
    z.object({
      row_number: z.number().int(),
      message: z.string(),
    }),
  ),
});
export type AdminImportResponse = z.infer<typeof AdminImportResponseSchema>;

export const ShareJourneyResponseSchema = z.object({
  code: z.string(),
  url: z.string(),
});

export const SharedJourneyResponseSchema = z.object({
  code: z.string(),
  journey_snapshot: JourneySchema,
  created_at: z.string(),
});

export const RoutePageSummarySchema = z.object({
  slug: z.string(),
  from_stop: z.string(),
  to_stop: z.string(),
  from_name: z.string(),
  from_name_bn: z.string().nullable(),
  to_name: z.string(),
  to_name_bn: z.string().nullable(),
  title: z.string(),
  title_bn: z.string().nullable(),
  intro: z.string().nullable(),
  intro_bn: z.string().nullable(),
  leg_count: z.number().int().optional(),
  min_fare: z.number().nullable().optional(),
  max_fare: z.number().nullable().optional(),
  n_reports: z.number().int().optional(),
  confidence: ConfidenceSchema.nullable().optional(),
});
export type RoutePageSummary = z.infer<typeof RoutePageSummarySchema>;

export const RoutePagesResponseSchema = z.object({
  route_pages: z.array(RoutePageSummarySchema),
});

export const RoutePageDetailSchema = z.object({
  route_page: RoutePageSummarySchema,
  journeys: z.array(JourneySchema),
  notice: z.string().nullable(),
});

const ApiErrorPayloadSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
});

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const DEVICE_ID_KEY = "gantavya_device_id";
let memoryDeviceId: string | null = null;
let accessTokenProvider: (() => string | null) | null = null;
let tokenRefresher: (() => Promise<string | null>) | null = null;

export function setAccessTokenProvider(provider: (() => string | null) | null): void {
  accessTokenProvider = provider;
}

export function setTokenRefresher(refresher: (() => Promise<string | null>) | null): void {
  tokenRefresher = refresher;
}

export function getDeviceId(): string {
  if (typeof window === "undefined") {
    return "server-render";
  }
  if (memoryDeviceId) {
    return memoryDeviceId;
  }
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_KEY);
    if (existing) {
      memoryDeviceId = existing;
      return existing;
    }
    const created =
      typeof window.crypto?.randomUUID === "function"
        ? window.crypto.randomUUID()
        : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(DEVICE_ID_KEY, created);
    memoryDeviceId = created;
    return created;
  } catch {
    memoryDeviceId = `dev-${Math.random().toString(36).slice(2, 10)}`;
    return memoryDeviceId;
  }
}

function getApiBaseUrl(): string {
  return `${env.apiUrl.replace(/\/+$/, "")}/api/v1`;
}

export async function apiFetch<T>(
  path: string,
  schema: z.ZodType<T>,
  init?: RequestInit & { revalidate?: number; skipRefresh?: boolean },
): Promise<T> {
  const { revalidate: _revalidate, skipRefresh, headers: customHeaders, ...rest } = init ?? {};
  const makeHeaders = (overrideToken?: string | null) => {
    const headers = new Headers(customHeaders);
    if (!headers.has("Content-Type") && !(rest.body instanceof FormData)) {
      headers.set("Content-Type", "application/json");
    }
    if (typeof window !== "undefined") {
      headers.set("X-Device-Id", getDeviceId());
      const token = overrideToken !== undefined ? overrideToken : accessTokenProvider?.();
      if (token && !headers.has("Authorization")) {
        headers.set("Authorization", `Bearer ${token}`);
      }
    }
    return headers;
  };

  const runFetch = (headers: Headers) => {
    const fetchOptions: RequestInit = {
      ...rest,
      headers,
    };
    return fetch(`${getApiBaseUrl()}${path}`, fetchOptions);
  };

  let res = await runFetch(makeHeaders());
  if (
    res.status === 401 &&
    !skipRefresh &&
    typeof window !== "undefined" &&
    tokenRefresher &&
    !path.startsWith("/auth/")
  ) {
    const nextToken = await tokenRefresher();
    if (nextToken) {
      res = await runFetch(makeHeaders(nextToken));
    }
  }

  const rawBody: unknown = await res.json().catch(() => null);

  if (!res.ok) {
    const parsedErr = ApiErrorPayloadSchema.safeParse(rawBody);
    if (parsedErr.success) {
      throw new ApiClientError(
        res.status,
        parsedErr.data.error.code,
        parsedErr.data.error.message,
      );
    }
    throw new ApiClientError(res.status, "http_error", `Request failed (${res.status})`);
  }

  return schema.parse(rawBody);
}

export function autocompletePlaces(q: string, lang: "en" | "bn") {
  const params = new URLSearchParams({ q, lang });
  return apiFetch(`/places/autocomplete?${params.toString()}`, AutocompleteResponseSchema);
}

export function reversePlace(lat: number, lng: number, lang: "en" | "bn") {
  const params = new URLSearchParams({ lat: String(lat), lng: String(lng), lang });
  return apiFetch(`/places/reverse?${params.toString()}`, ReversePlaceResponseSchema);
}

export function getStopsNear(
  near: string,
  radius = 1000,
  type?: string,
  revalidate?: number,
) {
  const params = new URLSearchParams({ near, radius: String(radius) });
  if (type) params.set("type", type);
  return apiFetch(`/stops?${params.toString()}`, StopsNearResponseSchema, { revalidate });
}

export function getStopDetail(id: string, lang: "en" | "bn" = "en", revalidate?: number) {
  return apiFetch(`/stops/${encodeURIComponent(id)}?lang=${lang}`, StopDetailSchema, {
    revalidate,
  });
}

export function getHubs(lang: "en" | "bn" = "en", revalidate?: number) {
  return apiFetch(`/hubs?lang=${lang}`, HubsResponseSchema, { revalidate });
}

export function getCoverage(revalidate?: number) {
  return apiFetch("/coverage", CoverageResponseSchema, { revalidate });
}

export function searchJourneys(payload: SearchRequest) {
  const body = SearchRequestSchema.parse(payload);
  return apiFetch("/journeys/search", SearchResponseSchema, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function getJourneySnapshot(searchId: string, journeyId: string) {
  return apiFetch(
    `/journeys/${encodeURIComponent(searchId)}/${encodeURIComponent(journeyId)}`,
    JourneySchema,
  );
}

export function getRoutePages(revalidate?: number) {
  return apiFetch("/route-pages", RoutePagesResponseSchema, { revalidate });
}

export function getRoutePageDetail(
  slug: string,
  lang: "en" | "bn" = "en",
  revalidate?: number,
) {
  return apiFetch(
    `/route-pages/${encodeURIComponent(slug)}?lang=${lang}`,
    RoutePageDetailSchema,
    { revalidate },
  );
}

export function shareJourney(journey: Journey) {
  return apiFetch("/journeys/share", ShareJourneyResponseSchema, {
    method: "POST",
    body: JSON.stringify({ journey_snapshot: journey }),
  });
}

export function getSharedJourney(code: string) {
  return apiFetch(`/s/${encodeURIComponent(code)}`, SharedJourneyResponseSchema);
}

export interface TripFeedbackPayload {
  search_id?: string | null;
  journey_snapshot: Journey;
  actual_minutes?: number;
  actual_cost?: number;
  delay_minutes?: number;
  rating?: number;
  notes?: string;
  hp?: string;
}

export function submitTripFeedback(payload: TripFeedbackPayload) {
  return apiFetch("/trips/feedback", OkResponseSchema, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export interface FareReportPayload {
  leg_id: string;
  amount: number;
  fare_basis: "per_person" | "per_vehicle";
  time_band?: "morning" | "day" | "evening" | "night";
  vehicle_type?: string;
  context?: {
    waited_min?: number;
    luggage?: boolean;
    rain?: boolean;
    festival?: boolean;
  };
  hp?: string;
  turnstile_token?: string;
}

export function submitFareReport(payload: FareReportPayload) {
  return apiFetch("/fares", OkResponseSchema, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export interface ProblemReportPayload {
  kind: "wrong_info" | "fare_change" | "missing_stop" | "other";
  target_type?: string;
  target_id?: string;
  note: string;
  hp?: string;
  turnstile_token?: string;
}

export function submitProblemReport(payload: ProblemReportPayload) {
  return apiFetch("/reports", OkResponseSchema, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function requestEmailOtp(email: string, consent: boolean, turnstileToken?: string) {
  return apiFetch("/auth/email/request", OkResponseSchema, {
    method: "POST",
    body: JSON.stringify({ email, consent, turnstile_token: turnstileToken }),
  });
}

export function verifyEmailOtp(email: string, code: string, consent: boolean) {
  return apiFetch("/auth/email/verify", AuthTokensResponseSchema, {
    method: "POST",
    body: JSON.stringify({ email, code, consent }),
  });
}

export function loginWithGoogle(idToken: string, consent: boolean) {
  return apiFetch("/auth/google", AuthTokensResponseSchema, {
    method: "POST",
    body: JSON.stringify({ id_token: idToken, consent }),
  });
}

export function refreshAuthToken(refreshToken: string) {
  return apiFetch("/auth/refresh", AuthTokensResponseSchema, {
    method: "POST",
    skipRefresh: true,
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
}

export function logoutAuth(refreshToken: string) {
  return apiFetch("/auth/logout", OkResponseSchema, {
    method: "POST",
    skipRefresh: true,
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
}

export function getMe() {
  return apiFetch("/me", UserProfileSchema);
}

export function patchMe(payload: { display_name?: string | null; language?: "en" | "bn" }) {
  return apiFetch("/me", UserProfileSchema, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deleteMe() {
  return apiFetch("/me", OkResponseSchema, { method: "DELETE" });
}

export function getMyTrips() {
  return apiFetch("/me/trips", SavedTripsResponseSchema);
}

export function saveMyTrip(journey: Journey, snapshotHash: string) {
  return apiFetch("/me/trips", SavedTripItemSchema, {
    method: "POST",
    body: JSON.stringify({ journey, snapshot_hash: snapshotHash }),
  });
}

export function deleteMyTrip(id: string) {
  return apiFetch(`/me/trips/${encodeURIComponent(id)}`, OkResponseSchema, {
    method: "DELETE",
  });
}

export interface SuggestStopPayload {
  name: string;
  name_bn?: string;
  type: string;
  lat: number;
  lng: number;
  landmark_hint?: string;
  turnstile_token?: string;
}

export function suggestStop(payload: SuggestStopPayload) {
  return apiFetch("/stops", OkResponseSchema, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export interface SuggestLegPayload {
  from_stop: string;
  to_stop: string;
  mode: string;
  fare_basis: "per_person" | "per_vehicle";
  seed_fare_low?: number;
  seed_fare_high?: number;
  typical_minutes: number;
  turnstile_token?: string;
}

export function suggestLeg(payload: SuggestLegPayload) {
  return apiFetch("/legs", OkResponseSchema, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

function adminHeaders(adminToken?: string): HeadersInit | undefined {
  return adminToken ? { "X-Admin-Token": adminToken } : undefined;
}

export function getAdminQueue(adminToken?: string) {
  return apiFetch("/admin/queue", AdminQueueResponseSchema, {
    headers: adminHeaders(adminToken),
  });
}

export function acceptHeldFare(fareId: string, adminToken?: string) {
  return apiFetch(`/admin/fares/${encodeURIComponent(fareId)}/accept`, AdminActionResponseSchema, {
    method: "POST",
    headers: adminHeaders(adminToken),
  });
}

export function rejectHeldFare(fareId: string, adminToken?: string) {
  return apiFetch(`/admin/fares/${encodeURIComponent(fareId)}/reject`, AdminActionResponseSchema, {
    method: "POST",
    headers: adminHeaders(adminToken),
  });
}

export function resolveAdminReport(reportId: string, adminToken?: string) {
  return apiFetch(
    `/admin/reports/${encodeURIComponent(reportId)}/resolve`,
    AdminActionResponseSchema,
    {
      method: "POST",
      headers: adminHeaders(adminToken),
    },
  );
}

export type CsvImportKind = "stops" | "legs" | "fares" | "route_pages";

export function importAdminCsv(kind: CsvImportKind, file: File, adminToken?: string) {
  const form = new FormData();
  form.append("file", file);
  return apiFetch(`/admin/import?kind=${encodeURIComponent(kind)}`, AdminImportResponseSchema, {
    method: "POST",
    headers: adminHeaders(adminToken),
    body: form,
  });
}

export async function downloadAdminTemplate(
  kind: CsvImportKind,
  adminToken?: string,
): Promise<void> {
  const headers = new Headers(adminHeaders(adminToken));
  if (typeof window !== "undefined") {
    const token = accessTokenProvider?.();
    if (token) headers.set("Authorization", `Bearer ${token}`);
  }
  const res = await fetch(`${getApiBaseUrl()}/admin/import/template/${encodeURIComponent(kind)}`, {
    headers,
  });
  if (!res.ok) {
    throw new ApiClientError(res.status, "template_error", `Download failed (${res.status})`);
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = `${kind}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}
