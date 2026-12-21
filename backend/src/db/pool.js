import pg from "pg";
import { getSettings } from "../core/config.js";
import { getDemoConn } from "./demo.js";

const { Pool } = pg;

/** @type {Map<string, pg.Pool>} */
const pools = new Map();

/**
 * Create a pg Pool safe for Supabase's transaction pooler (no named prepared statements).
 * @param {string} databaseUrl
 */
export function createPool(databaseUrl) {
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not configured");
  }
  return new Pool({
    connectionString: databaseUrl,
    max: 10,
  });
}

export function getPool(databaseUrl) {
  const url = databaseUrl ?? getSettings().databaseUrl;
  if (!pools.has(url)) {
    pools.set(url, createPool(url));
  }
  return pools.get(url);
}

export async function closeAllPools() {
  for (const pool of pools.values()) {
    await pool.end();
  }
  pools.clear();
}

export class PgDbClient {
  /** @param {pg.Pool} pool */
  constructor(pool) {
    this.pool = pool;
  }

  async query(sql, params = []) {
    return this.pool.query(sql, params);
  }

  async transaction(fn) {
    const client = await this.pool.connect();
    const txConn = {
      query: (sql, params = []) => client.query(sql, params),
      transaction: (nestedFn) => nestedFn(txConn),
    };
    try {
      await client.query("BEGIN");
      const result = await fn(txConn);
      await client.query("COMMIT");
      return result;
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }
}

/**
 * Resolve the active DB connection for an Express request (override, demo store, or Postgres).
 * @param {import("express").Request} req
 */
export function getDbFromRequest(req) {
  if (req.app.locals.dbOverride) {
    return req.app.locals.dbOverride;
  }
  const settings = req.app.locals.settings || getSettings();
  if (!settings.databaseUrl && settings.appEnv === "local") {
    return getDemoConn();
  }
  return new PgDbClient(getPool(settings.databaseUrl));
}
