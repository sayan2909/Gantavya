import dotenv from "dotenv";

dotenv.config({ quiet: true });

const VALID_APP_ENVS = new Set(["local", "staging", "production"]);

function normalizeAppEnv(value) {
  if (value === undefined || value === null) return "local";
  const text = String(value).trim().toLowerCase();
  if (!text) return "local";
  if (!VALID_APP_ENVS.has(text)) {
    throw new Error(`Invalid APP_ENV: ${value}`);
  }
  return text;
}

/**
 * Create an immutable application settings object from overrides or process.env.
 * @param {Record<string, unknown>} [overrides]
 */
export function createSettings(overrides = {}) {
  const env = process.env;
  const pick = (overrideKey, envKey, fallback = "") => {
    if (overrideKey in overrides && overrides[overrideKey] !== undefined) {
      return String(overrides[overrideKey]);
    }
    if (envKey in overrides && overrides[envKey] !== undefined) {
      return String(overrides[envKey]);
    }
    return env[envKey] !== undefined ? String(env[envKey]) : fallback;
  };

  const corsOrigins = pick("corsOrigins", "CORS_ORIGINS", "");
  const adminEmails = pick("adminEmails", "ADMIN_EMAILS", "");
  const appEnv = normalizeAppEnv(
    "appEnv" in overrides
      ? overrides.appEnv
      : "APP_ENV" in overrides
        ? overrides.APP_ENV
        : env.APP_ENV,
  );

  return {
    databaseUrl: pick("databaseUrl", "DATABASE_URL", ""),
    adminToken: pick("adminToken", "ADMIN_TOKEN", ""),
    internalJobToken: pick("internalJobToken", "INTERNAL_JOB_TOKEN", ""),
    corsOrigins,
    photonUrl: pick("photonUrl", "PHOTON_URL", ""),
    orsApiKey: pick("orsApiKey", "ORS_API_KEY", ""),
    turnstileSecret: pick("turnstileSecret", "TURNSTILE_SECRET", ""),
    appEnv,
    jwtSecret: pick("jwtSecret", "JWT_SECRET", ""),
    googleClientId: pick("googleClientId", "GOOGLE_CLIENT_ID", ""),
    emailApiKey: pick("emailApiKey", "EMAIL_API_KEY", ""),
    emailFrom: pick("emailFrom", "EMAIL_FROM", ""),
    nodemailerUrl: pick("nodemailerUrl", "NODEMAILER_URL", ""),
    mailerSecret: pick("mailerSecret", "MAILER_SECRET", ""),
    adminEmails,
    get corsOriginList() {
      return corsOrigins
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    },
    get adminEmailSet() {
      return new Set(
        adminEmails
          .split(",")
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean),
      );
    },
  };
}

export function getSettings() {
  return createSettings();
}
