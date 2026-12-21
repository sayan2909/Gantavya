import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { AppError } from "./errors.js";
import { getClientIp } from "./ratelimit.js";

export const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
export const ACCESS_TOKEN_TTL_MINUTES = 15;
export const REFRESH_TOKEN_TTL_DAYS = 30;
export const OTP_TTL_MINUTES = 10;
export const OTP_MAX_ATTEMPTS = 5;

export function timingSafeEqualStr(aStr, bStr) {
  if (!aStr || !bStr) return false;
  const a = Buffer.from(aStr, "utf8");
  const b = Buffer.from(bStr, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function hmacHash(secret, value) {
  if (!secret) {
    throw new Error("JWT_SECRET is not configured");
  }
  return crypto.createHmac("sha256", secret).update(value, "utf8").digest("hex");
}

export function createAccessToken({ userId, role, secret, now = new Date() }) {
  if (!secret) {
    throw new Error("JWT_SECRET is not configured");
  }
  const iat = Math.floor(now.getTime() / 1000);
  const exp = iat + ACCESS_TOKEN_TTL_MINUTES * 60;
  return jwt.sign({ sub: userId, role, iat, exp }, secret, { algorithm: "HS256" });
}

export function decodeAccessToken(token, secret) {
  if (!secret) {
    throw new AppError(401, "unauthorized", "Authentication is not configured");
  }
  try {
    const claims = jwt.verify(token, secret, { algorithms: ["HS256"] });
    if (!claims || typeof claims !== "object") {
      throw new AppError(401, "unauthorized", "Invalid or expired token");
    }
    return claims;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(401, "unauthorized", "Invalid or expired token");
  }
}

export function generateRefreshToken() {
  return crypto.randomBytes(32).toString("base64url");
}

export function requireDeviceId(req) {
  const cleaned = (req.get("x-device-id") || "").trim();
  if (!cleaned) {
    throw new AppError(400, "missing_device_id", "X-Device-Id header is required");
  }
  return cleaned;
}

export function extractBearerToken(authorization) {
  if (!authorization) return null;
  const idx = authorization.indexOf(" ");
  if (idx === -1) {
    throw new AppError(401, "unauthorized", "Invalid authorization header");
  }
  const scheme = authorization.slice(0, idx);
  const token = authorization.slice(idx + 1).trim();
  if (scheme.toLowerCase() !== "bearer" || !token) {
    throw new AppError(401, "unauthorized", "Invalid authorization header");
  }
  return token;
}

async function loadUserRow(conn, userId) {
  const res = await conn.query(
    `
    SELECT
      id::text AS id,
      google_sub,
      email,
      display_name,
      language,
      role,
      trust_score,
      banned,
      consent_at
    FROM users
    WHERE id = $1::uuid
    `,
    [userId],
  );
  return res.rows[0] ?? null;
}

export async function getCurrentUser(req, conn) {
  const token = extractBearerToken(req.get("authorization"));
  if (token === null) return null;

  const secret = req.app.locals.settings?.jwtSecret || "";
  const claims = decodeAccessToken(token, secret);
  const userId = claims.sub;
  if (!userId) {
    throw new AppError(401, "unauthorized", "Invalid token subject");
  }
  const user = await loadUserRow(conn, String(userId));
  if (!user) {
    throw new AppError(401, "unauthorized", "User not found");
  }
  return user;
}

export async function requireUser(req, conn) {
  const user = await getCurrentUser(req, conn);
  if (!user) {
    throw new AppError(401, "unauthorized", "Sign-in required");
  }
  return user;
}

export async function requireActiveUser(req, conn) {
  const user = await requireUser(req, conn);
  if (user.banned) {
    throw new AppError(403, "forbidden", "Account is suspended");
  }
  return user;
}

export async function requireModeratorOrAdmin(req, conn) {
  const authorization = req.get("authorization");
  if (authorization) {
    const user = await getCurrentUser(req, conn);
    if (!user || user.banned || !["moderator", "admin"].includes(user.role)) {
      throw new AppError(403, "forbidden", "Moderator or admin role required");
    }
    return { label: String(user.role), userId: String(user.id) };
  }

  const expected = req.app.locals.settings?.adminToken || "";
  const provided = req.get("x-admin-token") || "";
  if (expected && provided && timingSafeEqualStr(provided, expected)) {
    return { label: "admin", userId: null };
  }

  throw new AppError(401, "unauthorized", "Invalid admin credentials");
}

export async function verifyTurnstileIfConfigured(
  req,
  token,
  { requiredInProd = false, fetchFn = fetch } = {},
) {
  const settings = req.app.locals.settings || {};
  const secret = settings.turnstileSecret || "";
  const appEnv = settings.appEnv || "local";

  if (!secret) {
    if (requiredInProd && appEnv === "production" && !(token && token.trim())) {
      throw new AppError(400, "turnstile_required", "Bot verification is required");
    }
    return;
  }

  if (!token || !token.trim()) {
    throw new AppError(400, "turnstile_required", "Bot verification is required");
  }

  const remoteIp = getClientIp(req);
  const form = new URLSearchParams({ secret, response: token.trim() });
  if (remoteIp && remoteIp !== "unknown") {
    form.set("remoteip", remoteIp);
  }

  let ok = false;
  try {
    const resp = await fetchFn(TURNSTILE_VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
      signal: AbortSignal.timeout(4000),
    });
    if (resp.ok) {
      const payload = await resp.json();
      ok = Boolean(payload?.success);
    }
  } catch {
    ok = false;
  }

  if (!ok) {
    throw new AppError(403, "turnstile_failed", "Bot verification failed");
  }
}
