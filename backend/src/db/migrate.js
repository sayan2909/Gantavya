import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { getSettings } from "../core/config.js";
import { closeAllPools, getPool, PgDbClient } from "./pool.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_MIGRATIONS_DIR = path.resolve(__dirname, "..", "..", "db", "migrations");

export async function ensureMigrationsTable(conn) {
  await conn.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
}

export async function getAppliedMigrations(conn) {
  const res = await conn.query("SELECT version FROM schema_migrations");
  return new Set(res.rows.map((row) => row.version));
}

export async function applyMigrations(conn, migrationsDir = DEFAULT_MIGRATIONS_DIR) {
  if (!fs.existsSync(migrationsDir)) {
    throw new Error(`Migrations directory not found: ${migrationsDir}`);
  }

  await conn.transaction(async (tx) => {
    await ensureMigrationsTable(tx);
  });

  const applied = await getAppliedMigrations(conn);
  const sqlFiles = fs
    .readdirSync(migrationsDir)
    .filter((name) => name.endsWith(".sql"))
    .sort((a, b) => a.localeCompare(b));

  const newlyApplied = [];
  for (const filename of sqlFiles) {
    if (applied.has(filename)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, filename), "utf8");
    await conn.transaction(async (tx) => {
      await tx.query(sql);
      await tx.query("INSERT INTO schema_migrations (version) VALUES ($1)", [filename]);
    });
    newlyApplied.push(filename);
  }
  return newlyApplied;
}

async function main(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      dir: { type: "string", default: DEFAULT_MIGRATIONS_DIR },
    },
  });

  const databaseUrl = getSettings().databaseUrl;
  if (!databaseUrl) {
    console.error("Error: DATABASE_URL is not set");
    return 1;
  }

  const db = new PgDbClient(getPool(databaseUrl));
  try {
    const applied = await applyMigrations(db, path.resolve(values.dir));
    if (applied.length > 0) {
      for (const name of applied) {
        console.log(`Applied ${name}`);
      }
    } else {
      console.log("No pending migrations");
    }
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
