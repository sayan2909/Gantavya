import { AppError } from "./errors.js";
import { TTLCache } from "./ttlCache.js";

export const SEARCH_LIMIT_PER_DEVICE_MIN = 60;
export const SEARCH_LIMIT_PER_IP_MIN = 300;
export const WRITE_LIMIT_PER_DEVICE_HOUR = 10;
export const WRITE_LIMIT_PER_IP_HOUR = 60;
export const WRITE_LIMIT_PER_USER_HOUR = 20;
export const OTP_LIMIT_PER_EMAIL_HOUR = 3;
export const OTP_LIMIT_PER_IP_HOUR = 5;

const minuteCounters = new TTLCache({ maxsize: 50_000, ttlMs: 60 * 1000 });
const hourCounters = new TTLCache({ maxsize: 50_000, ttlMs: 3600 * 1000 });

export function clearRateLimits() {
  minuteCounters.clear();
  hourCounters.clear();
}

function increment(cache, key, limit) {
  const count = Number(cache.get(key) ?? 0) + 1;
  if (count > limit) {
    throw new AppError(429, "rate_limited", "Too many requests, please try again later");
  }
  cache.set(key, count);
}

export function getClientIp(req) {
  const forwardedHeader = req.get("x-forwarded-for") || "";
  const firstForwarded = forwardedHeader.split(",")[0].trim();
  if (firstForwarded) return firstForwarded;
  return req.ip || req.socket?.remoteAddress || "unknown";
}

export function checkSearchLimits(req, deviceId) {
  const ip = getClientIp(req);
  increment(minuteCounters, `search:ip:${ip}`, SEARCH_LIMIT_PER_IP_MIN);
  if (deviceId) {
    increment(minuteCounters, `search:dev:${deviceId}`, SEARCH_LIMIT_PER_DEVICE_MIN);
  }
}

export function checkWriteLimits(req, deviceId, userId = null) {
  const ip = getClientIp(req);
  increment(hourCounters, `write:ip:${ip}`, WRITE_LIMIT_PER_IP_HOUR);
  if (deviceId) {
    increment(hourCounters, `write:dev:${deviceId}`, WRITE_LIMIT_PER_DEVICE_HOUR);
  }
  if (userId) {
    increment(hourCounters, `write:user:${userId}`, WRITE_LIMIT_PER_USER_HOUR);
  }
}

export function checkOtpRequestLimits(req, email) {
  const ip = getClientIp(req);
  increment(hourCounters, `otp:ip:${ip}`, OTP_LIMIT_PER_IP_HOUR);
  increment(hourCounters, `otp:email:${String(email).toLowerCase()}`, OTP_LIMIT_PER_EMAIL_HOUR);
}
