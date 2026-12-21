import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { parse } from "csv-parse/sync";
import { z } from "zod";
import { getSettings } from "../core/config.js";
import { closeAllPools, getPool, PgDbClient } from "../db/pool.js";

export const VALID_STOP_TYPES = new Set([
  "station",
  "metro_station",
  "bus_stand",
  "bus_terminus",
  "toto_stand",
  "auto_stand",
  "taxi_stand",
  "ferry_ghat",
  "airport",
  "landmark",
  "market",
  "crossing",
]);

export const VALID_MODES = new Set([
  "walk",
  "toto",
  "e_rickshaw",
  "shared_auto",
  "auto",
  "yellow_taxi",
  "prepaid_taxi",
  "app_cab",
  "bike_taxi",
  "city_bus",
  "metro",
  "local_train",
  "train",
  "tram",
  "ferry",
  "flight",
]);

export const VALID_FARE_BASES = new Set(["per_person", "per_vehicle"]);
export const VALID_FARE_TYPES = new Set([
  "fixed",
  "metered",
  "tariff_card",
  "negotiated",
  "app_estimate",
]);
export const VALID_SCHEDULE_TYPES = new Set([
  "frequency",
  "fills_up",
  "on_demand",
  "timetable",
]);
export const VALID_TIME_BANDS = new Set(["morning", "day", "evening", "night"]);

function optStr(value) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text || null;
}

function splitPipes(value) {
  if (Array.isArray(value)) return value;
  const text = optStr(value);
  if (!text) return [];
  return text
    .split("|")
    .map((p) => p.trim())
    .filter(Boolean);
}

function parseBool(value) {
  if (typeof value === "boolean") return value;
  const text = (optStr(value) || "").toLowerCase();
  if (["", "false", "0", "no", "n"].includes(text)) return false;
  if (["true", "1", "yes", "y"].includes(text)) return true;
  throw new Error(`Invalid boolean value: ${JSON.stringify(value)}`);
}

function optFloat(value) {
  if (typeof value === "number") {
    if (Number.isNaN(value)) throw new Error("Invalid number");
    return value;
  }
  const text = optStr(value);
  if (text === null) return null;
  const num = Number(text);
  if (Number.isNaN(num)) throw new Error(`Invalid number: ${text}`);
  return num;
}

function optInt(value) {
  if (typeof value === "number") {
    if (!Number.isInteger(value)) throw new Error("Invalid integer");
    return value;
  }
  const text = optStr(value);
  if (text === null) return null;
  if (!/^-?\d+$/.test(text)) throw new Error(`Invalid integer: ${text}`);
  return Number.parseInt(text, 10);
}

function optDatetime(value) {
  if (value instanceof Date) return value;
  const text = optStr(value);
  if (text === null) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const dt = new Date(`${text}T00:00:00.000Z`);
    if (Number.isNaN(dt.getTime())) throw new Error(`Invalid date: ${text}`);
    return dt;
  }
  const dt = new Date(text);
  if (Number.isNaN(dt.getTime())) throw new Error(`Invalid datetime: ${text}`);
  return dt;
}

export function buildSearchText(name, nameBn, aliases) {
  const parts = [name, ...(nameBn ? [nameBn] : []), ...aliases];
  const seen = new Set();
  const out = [];
  for (const p of parts) {
    if (!p) continue;
    const cleaned = p.trim().toLowerCase();
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      out.push(cleaned);
    }
  }
  return out.join(" ");
}

export function pairDirections(directionsEn, directionsBn) {
  const total = Math.max(directionsEn.length, directionsBn.length);
  const out = [];
  for (let i = 0; i < total; i++) {
    out.push({
      en: i < directionsEn.length ? directionsEn[i] : "",
      bn: i < directionsBn.length ? directionsBn[i] : "",
    });
  }
  return out;
}

export const StopCsvRowSchema = z
  .object({
    name: z.unknown(),
    name_bn: z.unknown().optional(),
    aliases: z.unknown().optional(),
    type: z.unknown(),
    lat: z.unknown(),
    lng: z.unknown(),
    landmark_hint: z.unknown().optional(),
    landmark_hint_bn: z.unknown().optional(),
    photo_urls: z.unknown().optional(),
    parent_name: z.unknown().optional(),
    zone: z.unknown().optional(),
    region_code: z.unknown().optional(),
    last_verified_at: z.unknown().optional(),
  })
  .transform((raw) => {
    const name = optStr(raw.name);
    if (!name) throw new Error("name is required");
    const type = (optStr(raw.type) || "").toLowerCase();
    if (!VALID_STOP_TYPES.has(type)) throw new Error(`Invalid stop type: ${raw.type}`);
    const lat = optFloat(raw.lat);
    const lng = optFloat(raw.lng);
    if (lat === null || lat < -90 || lat > 90) throw new Error(`lat out of range: ${raw.lat}`);
    if (lng === null || lng < -180 || lng > 180) throw new Error(`lng out of range: ${raw.lng}`);

    return {
      name,
      name_bn: optStr(raw.name_bn),
      aliases: splitPipes(raw.aliases),
      type,
      lat,
      lng,
      landmark_hint: optStr(raw.landmark_hint),
      landmark_hint_bn: optStr(raw.landmark_hint_bn),
      photo_urls: splitPipes(raw.photo_urls),
      parent_name: optStr(raw.parent_name),
      zone: (optStr(raw.zone) || "kolkata").toLowerCase(),
      region_code: (optStr(raw.region_code) || "WB").toUpperCase(),
      last_verified_at: optDatetime(raw.last_verified_at),
    };
  });

export const LegCsvRowSchema = z
  .object({
    from_name: z.unknown(),
    to_name: z.unknown(),
    mode: z.unknown(),
    operator: z.unknown().optional(),
    vehicle_type: z.unknown().optional(),
    fare_basis: z.unknown().optional(),
    fare_type: z.unknown().optional(),
    official_fare: z.unknown().optional(),
    seed_fare_low: z.unknown().optional(),
    seed_fare_high: z.unknown().optional(),
    typical_minutes: z.unknown(),
    distance_km: z.unknown().optional(),
    reliability: z.unknown().optional(),
    directions_en: z.unknown().optional(),
    directions_bn: z.unknown().optional(),
    schedule_type: z.unknown().optional(),
    interval_min: z.unknown().optional(),
    first: z.unknown().optional(),
    last: z.unknown().optional(),
    reverse: z.unknown().optional(),
    notes: z.unknown().optional(),
    last_verified_at: z.unknown().optional(),
  })
  .transform((raw) => {
    const fromName = optStr(raw.from_name);
    const toName = optStr(raw.to_name);
    if (!fromName || !toName) throw new Error("from_name and to_name are required");
    const mode = (optStr(raw.mode) || "").toLowerCase();
    if (!VALID_MODES.has(mode)) throw new Error(`Invalid mode: ${raw.mode}`);
    const fareBasis = (optStr(raw.fare_basis) || "per_person").toLowerCase();
    if (!VALID_FARE_BASES.has(fareBasis)) throw new Error(`Invalid fare_basis: ${raw.fare_basis}`);
    const fareType = (optStr(raw.fare_type) || "negotiated").toLowerCase();
    if (!VALID_FARE_TYPES.has(fareType)) throw new Error(`Invalid fare_type: ${raw.fare_type}`);

    const officialFare = optFloat(raw.official_fare);
    const seedFareLow = optFloat(raw.seed_fare_low);
    const seedFareHigh = optFloat(raw.seed_fare_high);
    const distanceKm = optFloat(raw.distance_km);
    for (const val of [officialFare, seedFareLow, seedFareHigh, distanceKm]) {
      if (val !== null && val < 0) throw new Error("Numeric fare/distance cannot be negative");
    }

    const typicalMinutes = optInt(raw.typical_minutes);
    if (typicalMinutes === null || typicalMinutes <= 0) {
      throw new Error("typical_minutes must be a positive integer");
    }

    const intervalMin = optInt(raw.interval_min);
    if (intervalMin !== null && intervalMin <= 0) {
      throw new Error("interval_min must be positive");
    }

    let reliability = optFloat(raw.reliability);
    if (reliability === null) reliability = 0.8;
    if (reliability < 0 || reliability > 1) {
      throw new Error("reliability must be between 0 and 1");
    }

    const schedRaw = optStr(raw.schedule_type);
    const scheduleType = schedRaw ? schedRaw.toLowerCase() : null;
    if (scheduleType !== null && !VALID_SCHEDULE_TYPES.has(scheduleType)) {
      throw new Error(`Invalid schedule_type: ${raw.schedule_type}`);
    }

    return {
      from_name: fromName,
      to_name: toName,
      mode,
      operator: optStr(raw.operator),
      vehicle_type: optStr(raw.vehicle_type),
      fare_basis: fareBasis,
      fare_type: fareType,
      official_fare: officialFare,
      seed_fare_low: seedFareLow,
      seed_fare_high: seedFareHigh,
      typical_minutes: typicalMinutes,
      distance_km: distanceKm,
      reliability,
      directions_en: splitPipes(raw.directions_en),
      directions_bn: splitPipes(raw.directions_bn),
      schedule_type: scheduleType,
      interval_min: intervalMin,
      first: optStr(raw.first),
      last: optStr(raw.last),
      reverse: parseBool(raw.reverse),
      notes: optStr(raw.notes),
      last_verified_at: optDatetime(raw.last_verified_at),
    };
  });

export const FareCsvRowSchema = z
  .object({
    from_name: z.unknown(),
    to_name: z.unknown(),
    mode: z.unknown(),
    amount: z.unknown(),
    fare_basis: z.unknown(),
    time_band: z.unknown().optional(),
    traveled_at: z.unknown(),
    vehicle_type: z.unknown().optional(),
    waited_min: z.unknown().optional(),
  })
  .transform((raw) => {
    const fromName = optStr(raw.from_name);
    const toName = optStr(raw.to_name);
    if (!fromName || !toName) throw new Error("from_name and to_name are required");
    const mode = (optStr(raw.mode) || "").toLowerCase();
    if (!VALID_MODES.has(mode)) throw new Error(`Invalid mode: ${raw.mode}`);
    const amount = optFloat(raw.amount);
    if (amount === null || amount <= 0 || amount > 20000) {
      throw new Error("amount must be > 0 and <= 20000");
    }
    const fareBasis = (optStr(raw.fare_basis) || "").toLowerCase();
    if (!VALID_FARE_BASES.has(fareBasis)) throw new Error(`Invalid fare_basis: ${raw.fare_basis}`);

    const tbRaw = optStr(raw.time_band);
    const timeBand = tbRaw ? tbRaw.toLowerCase() : null;
    if (timeBand !== null && !VALID_TIME_BANDS.has(timeBand)) {
      throw new Error(`Invalid time_band: ${raw.time_band}`);
    }

    const traveledAt = optDatetime(raw.traveled_at);
    if (!traveledAt) throw new Error("traveled_at is required");

    const waitedMin = optInt(raw.waited_min);
    if (waitedMin !== null && waitedMin < 0) throw new Error("waited_min cannot be negative");

    return {
      from_name: fromName,
      to_name: toName,
      mode,
      amount,
      fare_basis: fareBasis,
      time_band: timeBand,
      traveled_at: traveledAt,
      vehicle_type: optStr(raw.vehicle_type),
      waited_min: waitedMin,
    };
  });

export const RoutePageCsvRowSchema = z
  .object({
    slug: z.unknown(),
    from_name: z.unknown(),
    to_name: z.unknown(),
    title: z.unknown(),
    title_bn: z.unknown().optional(),
    intro: z.unknown().optional(),
    intro_bn: z.unknown().optional(),
  })
  .transform((raw) => {
    const slug = optStr(raw.slug);
    const fromName = optStr(raw.from_name);
    const toName = optStr(raw.to_name);
    const title = optStr(raw.title);
    if (!slug || !fromName || !toName || !title) {
      throw new Error("slug, from_name, to_name, and title are required");
    }
    return {
      slug,
      from_name: fromName,
      to_name: toName,
      title,
      title_bn: optStr(raw.title_bn),
      intro: optStr(raw.intro),
      intro_bn: optStr(raw.intro_bn),
    };
  });

async function resolveStopId(conn, name) {
  const res = await conn.query(
    "SELECT id FROM stops WHERE LOWER(name) = LOWER($1) LIMIT 1",
    [name],
  );
  if (res.rows.length === 0) {
    throw new Error(`Stop not found: ${JSON.stringify(name)}`);
  }
  return res.rows[0].id;
}

async function upsertStop(conn, row) {
  const parentId = row.parent_name ? await resolveStopId(conn, row.parent_name) : null;
  const searchText = buildSearchText(row.name, row.name_bn, row.aliases);
  const existing = await conn.query(
    "SELECT id FROM stops WHERE LOWER(name) = LOWER($1) AND zone = $2 LIMIT 1",
    [row.name, row.zone],
  );

  if (existing.rows.length > 0) {
    await conn.query(
      `
      UPDATE stops
      SET name = $1,
          name_bn = $2,
          aliases = $3,
          search_text = $4,
          type = $5,
          location = ST_SetSRID(ST_MakePoint($6, $7), 4326)::geography,
          landmark_hint = $8,
          landmark_hint_bn = $9,
          photo_urls = $10,
          parent_stop_id = $11,
          region_code = $12,
          source = 'admin',
          status = 'verified',
          last_verified_at = $13
      WHERE id = $14
      `,
      [
        row.name,
        row.name_bn,
        row.aliases,
        searchText,
        row.type,
        row.lng,
        row.lat,
        row.landmark_hint,
        row.landmark_hint_bn,
        row.photo_urls,
        parentId,
        row.region_code,
        row.last_verified_at,
        existing.rows[0].id,
      ],
    );
  } else {
    await conn.query(
      `
      INSERT INTO stops (
        name, name_bn, aliases, search_text, type, location,
        landmark_hint, landmark_hint_bn, photo_urls, parent_stop_id,
        region_code, zone, source, status, last_verified_at
      ) VALUES (
        $1, $2, $3, $4, $5, ST_SetSRID(ST_MakePoint($6, $7), 4326)::geography,
        $8, $9, $10, $11, $12, $13, 'admin', 'verified', $14
      )
      `,
      [
        row.name,
        row.name_bn,
        row.aliases,
        searchText,
        row.type,
        row.lng,
        row.lat,
        row.landmark_hint,
        row.landmark_hint_bn,
        row.photo_urls,
        parentId,
        row.region_code,
        row.zone,
        row.last_verified_at,
      ],
    );
  }
}

async function upsertSingleLeg(conn, { fromStop, toStop, row, directions }) {
  const existing = await conn.query(
    `
    SELECT id FROM legs
    WHERE from_stop = $1
      AND to_stop = $2
      AND mode = $3
      AND COALESCE(vehicle_type, '') = COALESCE($4, '')
    LIMIT 1
    `,
    [fromStop, toStop, row.mode, row.vehicle_type],
  );

  const directionsJson = JSON.stringify(directions);
  let legId;

  if (existing.rows.length > 0) {
    legId = existing.rows[0].id;
    await conn.query(
      `
      UPDATE legs
      SET operator = $1,
          vehicle_type = $2,
          fare_basis = $3,
          fare_type = $4,
          official_fare = $5,
          seed_fare_low = $6,
          seed_fare_high = $7,
          typical_minutes = $8,
          distance_km = $9,
          reliability = $10,
          directions = $11::jsonb,
          notes = $12,
          status = 'verified',
          source = 'admin',
          last_verified_at = $13,
          updated_at = now()
      WHERE id = $14
      `,
      [
        row.operator,
        row.vehicle_type,
        row.fare_basis,
        row.fare_type,
        row.official_fare,
        row.seed_fare_low,
        row.seed_fare_high,
        row.typical_minutes,
        row.distance_km,
        row.reliability,
        directionsJson,
        row.notes,
        row.last_verified_at,
        legId,
      ],
    );
  } else {
    const inserted = await conn.query(
      `
      INSERT INTO legs (
        from_stop, to_stop, mode, operator, vehicle_type, fare_basis,
        fare_type, official_fare, seed_fare_low, seed_fare_high,
        typical_minutes, distance_km, reliability, directions, notes,
        status, source, last_verified_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb,
        $15, 'verified', 'admin', $16
      )
      RETURNING id
      `,
      [
        fromStop,
        toStop,
        row.mode,
        row.operator,
        row.vehicle_type,
        row.fare_basis,
        row.fare_type,
        row.official_fare,
        row.seed_fare_low,
        row.seed_fare_high,
        row.typical_minutes,
        row.distance_km,
        row.reliability,
        directionsJson,
        row.notes,
        row.last_verified_at,
      ],
    );
    legId = inserted.rows[0].id;
  }

  if (row.schedule_type) {
    const params = {};
    if (row.first) params.first = row.first;
    if (row.last) params.last = row.last;
    if (row.interval_min !== null) params.interval_min = row.interval_min;
    await conn.query(
      `
      INSERT INTO leg_schedules (leg_id, schedule_type, params)
      VALUES ($1, $2, $3::jsonb)
      ON CONFLICT (leg_id) DO UPDATE
      SET schedule_type = EXCLUDED.schedule_type,
          params = EXCLUDED.params
      `,
      [legId, row.schedule_type, JSON.stringify(params)],
    );
  }
}

async function upsertLeg(conn, row) {
  const fromStop = await resolveStopId(conn, row.from_name);
  const toStop = await resolveStopId(conn, row.to_name);
  if (fromStop === toStop) {
    throw new Error("from_name and to_name must refer to different stops");
  }
  const directions = pairDirections(row.directions_en, row.directions_bn);
  await upsertSingleLeg(conn, { fromStop, toStop, row, directions });
  if (row.reverse) {
    await upsertSingleLeg(conn, { fromStop: toStop, toStop: fromStop, row, directions: [] });
  }
}

async function insertFare(conn, row) {
  const fromStop = await resolveStopId(conn, row.from_name);
  const toStop = await resolveStopId(conn, row.to_name);

  const legRes = await conn.query(
    `
    SELECT id FROM legs
    WHERE from_stop = $1
      AND to_stop = $2
      AND mode = $3
      AND ($4::text IS NULL OR COALESCE(vehicle_type, '') = $5)
    LIMIT 1
    `,
    [fromStop, toStop, row.mode, row.vehicle_type, row.vehicle_type],
  );
  if (legRes.rows.length === 0) {
    throw new Error(
      `Leg not found for ${JSON.stringify(row.from_name)} -> ${JSON.stringify(row.to_name)} (${row.mode})`,
    );
  }
  const legId = legRes.rows[0].id;

  const dupRes = await conn.query(
    `
    SELECT 1 FROM fare_observations
    WHERE leg_id = $1
      AND amount = $2
      AND fare_basis = $3
      AND COALESCE(vehicle_type, '') = COALESCE($4, '')
      AND COALESCE(time_band, '') = COALESCE($5, '')
      AND traveled_at = $6
      AND source = 'admin'
    LIMIT 1
    `,
    [legId, row.amount, row.fare_basis, row.vehicle_type, row.time_band, row.traveled_at],
  );
  if (dupRes.rows.length > 0) return false;

  const context = {};
  if (row.waited_min !== null) context.waited_min = row.waited_min;

  await conn.query(
    `
    INSERT INTO fare_observations (
      leg_id, amount, fare_basis, vehicle_type, time_band,
      traveled_at, source, weight, status, context
    ) VALUES (
      $1, $2, $3, $4, $5, $6, 'admin', 1.0, 'accepted', $7::jsonb
    )
    `,
    [
      legId,
      row.amount,
      row.fare_basis,
      row.vehicle_type,
      row.time_band,
      row.traveled_at,
      JSON.stringify(context),
    ],
  );
  return true;
}

async function upsertRoutePage(conn, row) {
  const fromStop = await resolveStopId(conn, row.from_name);
  const toStop = await resolveStopId(conn, row.to_name);
  await conn.query(
    `
    INSERT INTO route_pages (slug, from_stop, to_stop, title, title_bn, intro, intro_bn)
    VALUES ($1, $2, $3, $4, $5, $6, $7)
    ON CONFLICT (slug) DO UPDATE
    SET from_stop = EXCLUDED.from_stop,
        to_stop = EXCLUDED.to_stop,
        title = EXCLUDED.title,
        title_bn = EXCLUDED.title_bn,
        intro = EXCLUDED.intro,
        intro_bn = EXCLUDED.intro_bn
    `,
    [row.slug, fromStop, toStop, row.title, row.title_bn, row.intro, row.intro_bn],
  );
}

async function processRow(conn, kind, rawRow) {
  if (kind === "stops") {
    await upsertStop(conn, StopCsvRowSchema.parse(rawRow));
    return true;
  }
  if (kind === "legs") {
    await upsertLeg(conn, LegCsvRowSchema.parse(rawRow));
    return true;
  }
  if (kind === "fares") {
    return insertFare(conn, FareCsvRowSchema.parse(rawRow));
  }
  if (kind === "route_pages") {
    await upsertRoutePage(conn, RoutePageCsvRowSchema.parse(rawRow));
    return true;
  }
  throw new Error(`Unsupported import kind: ${kind}`);
}

export function parseCsvRecords(csvText) {
  const cleaned = csvText.replace(/^\uFEFF/, "");
  if (!cleaned.trim()) return [];
  return parse(cleaned, {
    columns: true,
    skip_empty_lines: true,
    relax_column_count: true,
  });
}

export async function importCsvText(conn, kind, csvText) {
  const records = parseCsvRecords(csvText);
  const report = {
    kind,
    total_rows: 0,
    imported: 0,
    skipped_duplicates: 0,
    errors: [],
  };

  for (let idx = 0; idx < records.length; idx++) {
    const rowNumber = idx + 2;
    report.total_rows += 1;
    try {
      const imported = await conn.transaction(async (tx) => processRow(tx, kind, records[idx]));
      if (imported) {
        report.imported += 1;
      } else {
        report.skipped_duplicates += 1;
      }
    } catch (err) {
      const message =
        err instanceof z.ZodError
          ? err.issues.map((i) => i.message).join("; ")
          : err instanceof Error
            ? err.message
            : String(err);
      report.errors.push({ row_number: rowNumber, message });
    }
  }

  return report;
}

export async function importCsvFile(conn, kind, filePath) {
  const text = fs.readFileSync(filePath, "utf8");
  return importCsvText(conn, kind, text);
}

export function formatReport(report) {
  const lines = [
    `Import [${report.kind}]: total=${report.total_rows}, ` +
      `imported=${report.imported}, duplicates=${report.skipped_duplicates}, ` +
      `errors=${report.errors.length}`,
  ];
  for (const err of report.errors) {
    lines.push(`  Row ${err.row_number}: ${err.message}`);
  }
  return lines.join("\n");
}

async function main(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      kind: { type: "string" },
      file: { type: "string" },
    },
  });

  if (!values.kind || !["stops", "legs", "fares", "route_pages"].includes(values.kind)) {
    console.error("Error: --kind must be one of stops, legs, fares, route_pages");
    return 1;
  }
  if (!values.file) {
    console.error("Error: --file is required");
    return 1;
  }

  const filePath = path.resolve(values.file);
  if (!fs.existsSync(filePath)) {
    console.error(`Error: file not found: ${filePath}`);
    return 1;
  }

  const databaseUrl = getSettings().databaseUrl;
  if (!databaseUrl) {
    console.error("Error: DATABASE_URL is not set");
    return 1;
  }

  const db = new PgDbClient(getPool(databaseUrl));
  try {
    const report = await importCsvFile(db, values.kind, filePath);
    console.log(formatReport(report));
    return 0;
  } finally {
    await closeAllPools();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
