import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { applyMigrations } from "../src/db/migrate.js";
import { createPool } from "../src/db/pool.js";
import {
  buildSearchText,
  FareCsvRowSchema,
  formatReport,
  importCsvText,
  LegCsvRowSchema,
  pairDirections,
  RoutePageCsvRowSchema,
  StopCsvRowSchema,
} from "../src/services/imports.js";

test("createPool creates pg Pool", async () => {
  const pool = createPool("postgresql://user:pass@localhost:5432/gantavya");
  try {
    assert.equal(pool.options.max, 10);
  } finally {
    await pool.end();
  }
});

test("buildSearchText and pairDirections", () => {
  const text = buildSearchText("Sealdah Station", "শিয়ালদহ স্টেশন", ["Sealdah", "Sealdaha"]);
  assert.equal(text, "sealdah station শিয়ালদহ স্টেশন sealdah sealdaha");

  const paired = pairDirections(["Exit gate", "Cross road"], ["গেট দিয়ে বের হন"]);
  assert.deepEqual(paired, [
    { en: "Exit gate", bn: "গেট দিয়ে বের হন" },
    { en: "Cross road", bn: "" },
  ]);
});

test("CSV row validation accepts valid and rejects bad", () => {
  const stop = StopCsvRowSchema.parse({
    name: "Sealdah Station",
    name_bn: "শিয়ালদহ",
    aliases: "Sealdah|Sealdaha",
    type: "station",
    lat: "22.5697",
    lng: "88.3704",
    zone: "",
    region_code: "",
  });
  assert.deepEqual(stop.aliases, ["Sealdah", "Sealdaha"]);
  assert.equal(stop.zone, "kolkata");
  assert.equal(stop.region_code, "WB");

  assert.throws(() => {
    StopCsvRowSchema.parse({
      name: "Bad Stop",
      type: "spaceship_pad",
      lat: "22.5",
      lng: "88.3",
    });
  });

  const leg = LegCsvRowSchema.parse({
    from_name: "Sealdah Station",
    to_name: "Example Toto Stand",
    mode: "toto",
    typical_minutes: "10",
    reverse: "true",
  });
  assert.equal(leg.reverse, true);
  assert.equal(leg.fare_basis, "per_person");

  const fare = FareCsvRowSchema.parse({
    from_name: "Sealdah Station",
    to_name: "Example Toto Stand",
    mode: "toto",
    amount: "15",
    fare_basis: "per_person",
    traveled_at: "2026-12-14",
  });
  assert.equal(fare.amount, 15.0);

  const routePage = RoutePageCsvRowSchema.parse({
    slug: "sealdah-to-example",
    from_name: "Sealdah Station",
    to_name: "Example Toto Stand",
    title: "Sealdah to Example",
  });
  assert.equal(routePage.slug, "sealdah-to-example");
});

class FakeMigrationConn {
  constructor() {
    this.applied = [];
    this.executedSql = [];
  }
  async transaction(fn) {
    return fn(this);
  }
  async query(sql, params = []) {
    const normalized = sql.replace(/\s+/g, " ").trim();
    if (normalized.startsWith("SELECT version FROM schema_migrations")) {
      return { rows: this.applied.map((v) => ({ version: v })) };
    }
    if (normalized.startsWith("INSERT INTO schema_migrations")) {
      this.applied.push(String(params[0]));
      return { rows: [] };
    }
    this.executedSql.push(sql);
    return { rows: [] };
  }
}

test("applyMigrations runs in order and only once", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "gantavya-mig-"));
  try {
    fs.writeFileSync(path.join(tmpDir, "002_second.sql"), "SELECT 2;", "utf8");
    fs.writeFileSync(path.join(tmpDir, "001_first.sql"), "SELECT 1;", "utf8");

    const conn = new FakeMigrationConn();
    const firstRun = await applyMigrations(conn, tmpDir);
    const secondRun = await applyMigrations(conn, tmpDir);

    assert.deepEqual(firstRun, ["001_first.sql", "002_second.sql"]);
    assert.deepEqual(secondRun, []);
    const migrationQueries = conn.executedSql.filter((s) => !s.trim().startsWith("CREATE TABLE"));
    assert.deepEqual(migrationQueries, ["SELECT 1;", "SELECT 2;"]);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

class FakeImportConn {
  constructor() {
    this.stops = new Map();
  }
  async transaction(fn) {
    return fn(this);
  }
  async query(sql, params = []) {
    const normalized = sql.replace(/\s+/g, " ").trim();
    if (normalized.includes("SELECT id FROM stops WHERE LOWER(name) = LOWER($1) AND zone = $2")) {
      const key = `${String(params[0]).toLowerCase()}\0${String(params[1])}`;
      const stopId = this.stops.get(key);
      return { rows: stopId ? [{ id: stopId }] : [] };
    }
    if (normalized.startsWith("INSERT INTO stops")) {
      const key = `${String(params[0]).toLowerCase()}\0${String(params[12])}`;
      this.stops.set(key, `stop-${this.stops.size + 1}`);
      return { rows: [] };
    }
    if (normalized.startsWith("UPDATE stops")) {
      return { rows: [] };
    }
    return { rows: [] };
  }
}

test("importCsvText reports bad rows without aborting", async () => {
  const csvText =
    "name,name_bn,aliases,type,lat,lng,landmark_hint,landmark_hint_bn," +
    "photo_urls,parent_name,zone,region_code,last_verified_at\n" +
    "Sealdah Station,,Sealdah,station,22.5697,88.3704,,,,,kolkata,WB,\n" +
    "Bad Row,,Bad,unknown_type,22.5,88.3,,,,,kolkata,WB,\n" +
    "Howrah Station,,Howrah,station,22.5839,88.3426,,,,,kolkata,WB,\n";
  const conn = new FakeImportConn();

  const report = await importCsvText(conn, "stops", csvText);
  assert.equal(report.total_rows, 3);
  assert.equal(report.imported, 2);
  assert.equal(report.errors.length, 1);
  assert.equal(report.errors[0].row_number, 3);
  const rendered = formatReport(report);
  assert.ok(rendered.includes("Row 3:"));
});
