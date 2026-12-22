import pg from "pg";
import { getSettings } from "../core/config.js";

const { Pool } = pg;

/** @type {Map<string, pg.Pool>} */
const pools = new Map();

/**
 * Determine whether a Postgres connection string should use TLS (e.g. Supabase).
 * @param {string} databaseUrl
 */
export function shouldUseSsl(databaseUrl) {
  try {
    const parsed = new URL(databaseUrl);
    const host = parsed.hostname.toLowerCase();
    const sslMode = (parsed.searchParams.get("sslmode") || "").toLowerCase();
    if (sslMode === "disable") return false;
    if (sslMode === "require" || sslMode === "verify-ca" || sslMode === "verify-full") {
      return true;
    }
    if (host === "localhost" || host === "127.0.0.1" || host === "::1") {
      return false;
    }
    return host.endsWith(".supabase.co") || host.endsWith(".pooler.supabase.com");
  } catch {
    return false;
  }
}

/**
 * Create a pg Pool safe for Supabase's transaction pooler (TLS + no named prepared statements).
 * @param {string} databaseUrl
 */
export function createPool(databaseUrl) {
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not configured");
  }
  const useSsl = shouldUseSsl(databaseUrl);
  return new Pool({
    connectionString: databaseUrl,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 15000,
    ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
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
 * Resolve the active DB connection for an Express request (test override or Supabase Postgres).
 * @param {import("express").Request} req
 */
export function getDbFromRequest(req) {
  if (req.app.locals.dbOverride) {
    return req.app.locals.dbOverride;
  }
  const settings = req.app.locals.settings || getSettings();
  return new PgDbClient(getPool(settings.databaseUrl));
}
