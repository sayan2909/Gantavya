import crypto from "node:crypto";
import { Router } from "express";
import { OAuth2Client } from "google-auth-library";
import { AppError, validateOrThrow } from "../core/errors.js";
import { checkOtpRequestLimits, getClientIp } from "../core/ratelimit.js";
import {
  ACCESS_TOKEN_TTL_MINUTES,
  createAccessToken,
  generateRefreshToken,
  hmacHash,
  OTP_MAX_ATTEMPTS,
  OTP_TTL_MINUTES,
  REFRESH_TOKEN_TTL_DAYS,
  timingSafeEqualStr,
  verifyTurnstileIfConfigured,
} from "../core/security.js";
import { getDbFromRequest } from "../db/pool.js";
import {
  EmailOtpRequestSchema,
  EmailOtpVerifyRequestSchema,
  GoogleAuthRequestSchema,
  RefreshTokenRequestSchema,
} from "../schemas/requests.js";
import { formatIso } from "./_mappers.js";

export const authRouter = Router();

const googleClient = new OAuth2Client();

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function rowToUserProfile(row) {
  return {
    id: String(row.id),
    email: String(row.email),
    display_name: row.display_name ?? null,
    language: row.language || "en",
    role: row.role || "user",
    trust_score: Number(row.trust_score ?? 1.0),
    banned: Boolean(row.banned || false),
    consent_at: formatIso(row.consent_at),
  };
}

export async function sendOtpEmail({
  toEmail,
  code,
  appEnv,
  emailApiKey,
  emailFrom,
  nodemailerUrl = "",
  mailerSecret = "",
  fetchFn = fetch,
}) {
  if (appEnv === "local") {
    console.log(
      `[gantavya-auth] Local dev OTP for ${toEmail}: ${code} (expires in ${OTP_TTL_MINUTES} minutes)`,
    );
  }

  if (nodemailerUrl) {
    try {
      const resp = await fetchFn(nodemailerUrl, {
        method: "POST",
        headers: {
          "X-Mailer-Secret": mailerSecret,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          to: toEmail,
          code,
          expires_minutes: OTP_TTL_MINUTES,
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (resp.status < 400) return;

      const contentType = resp.headers.get("content-type") || "";
      const payload = contentType.startsWith("application/json") ? await resp.json() : {};
      const errCode = String(payload?.error || "");
      if (
        appEnv === "local" &&
        (errCode === "smtp_not_configured" || errCode === "mailer_secret_not_configured")
      ) {
        console.warn(
          "[gantavya-auth] Nodemailer SMTP credentials not configured; using local console OTP fallback.",
        );
        return;
      }
      throw new AppError(
        502,
        "email_send_failed",
        String(
          payload?.message ||
            "Could not send sign-in email via Nodemailer. Check SMTP settings.",
        ),
      );
    } catch (err) {
      if (err instanceof AppError) throw err;
      if (appEnv === "local" && !emailApiKey) {
        console.warn(
          `[gantavya-auth] Nodemailer endpoint unreachable (${err.message}); using local console OTP.`,
        );
        return;
      }
      throw new AppError(502, "email_send_failed", "Could not reach Nodemailer service");
    }
  }

  if (appEnv === "local" && !(emailApiKey && emailFrom)) {
    return;
  }

  if (!emailApiKey || !emailFrom) {
    throw new AppError(500, "email_not_configured", "Email delivery is not configured");
  }

  const subject = "Your Gantavya sign-in code";
  const textBody =
    `Your 6-digit Gantavya code is ${code}. ` +
    `It expires in ${OTP_TTL_MINUTES} minutes. ` +
    "If you did not ask for this code, you can ignore this email.";

  let resp;
  if (emailApiKey.startsWith("xkeysib-")) {
    resp = await fetchFn("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": emailApiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        sender: { email: emailFrom },
        to: [{ email: toEmail }],
        subject,
        textContent: textBody,
      }),
      signal: AbortSignal.timeout(5000),
    });
  } else {
    resp = await fetchFn("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${emailApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: emailFrom,
        to: [toEmail],
        subject,
        text: textBody,
      }),
      signal: AbortSignal.timeout(5000),
    });
  }

  if (resp.status >= 400) {
    throw new AppError(502, "email_send_failed", "Could not send sign-in email");
  }
}

export async function verifyGoogleIdToken(token, clientId) {
  if (!clientId) {
    throw new AppError(500, "google_not_configured", "Google sign-in not configured");
  }
  let ticket;
  try {
    ticket = await googleClient.verifyIdToken({
      idToken: token,
      audience: clientId,
    });
  } catch {
    throw new AppError(401, "unauthorized", "Invalid Google ID token");
  }
  const claims = ticket.getPayload();
  if (!claims || !claims.email || !claims.sub) {
    throw new AppError(401, "unauthorized", "Google token missing email");
  }
  return claims;
}

async function upsertUserOnSignin(conn, { email, googleSub = null, consent = false, adminEmails }) {
  const normalizedEmail = email.trim().toLowerCase();
  const consentTs = consent ? new Date() : null;

  const existingRes = await conn.query(
    `
    SELECT id::text AS id, google_sub, email, display_name, language,
           role, trust_score, banned, consent_at
    FROM users
    WHERE email = $1
    `,
    [normalizedEmail],
  );
  const existing = existingRes.rows[0];

  if (existing) {
    if (googleSub && !existing.google_sub) {
      await conn.query("UPDATE users SET google_sub = $1 WHERE id = $2::uuid", [
        googleSub,
        existing.id,
      ]);
      existing.google_sub = googleSub;
    }
    if (consentTs !== null && (existing.consent_at === null || existing.consent_at === undefined)) {
      await conn.query("UPDATE users SET consent_at = $1 WHERE id = $2::uuid", [
        consentTs,
        existing.id,
      ]);
      existing.consent_at = consentTs;
    }
    return existing;
  }

  const role = adminEmails.has(normalizedEmail) ? "admin" : "user";
  const createdRes = await conn.query(
    `
    INSERT INTO users (google_sub, email, role, consent_at)
    VALUES ($1, $2, $3, $4)
    RETURNING id::text AS id, google_sub, email, display_name, language,
              role, trust_score, banned, consent_at
    `,
    [googleSub, normalizedEmail, role, consentTs],
  );
  return createdRes.rows[0];
}

async function issueSessionTokens(conn, { user, jwtSecret }) {
  if (user.banned) {
    throw new AppError(403, "forbidden", "Account is suspended");
  }
  const accessToken = createAccessToken({
    userId: String(user.id),
    role: String(user.role),
    secret: jwtSecret,
  });
  const rawRefresh = generateRefreshToken();
  const tokenHash = hmacHash(jwtSecret, rawRefresh);
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 86_400_000);
  await conn.query(
    `
    INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
    VALUES ($1::uuid, $2, $3)
    `,
    [user.id, tokenHash, expiresAt],
  );
  return {
    access_token: accessToken,
    refresh_token: rawRefresh,
    token_type: "bearer",
    expires_in: ACCESS_TOKEN_TTL_MINUTES * 60,
    user: rowToUserProfile(user),
  };
}

authRouter.post(
  "/auth/email/request",
  asyncHandler(async (req, res) => {
    const body = validateOrThrow(EmailOtpRequestSchema, req.body);
    await verifyTurnstileIfConfigured(req, body.turnstile_token, { requiredInProd: true });
    checkOtpRequestLimits(req, body.email);

    const settings = req.app.locals.settings || {};
    const jwtSecret = settings.jwtSecret || "";
    if (!jwtSecret) {
      throw new AppError(500, "auth_not_configured", "JWT_SECRET is not set");
    }

    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
    const codeHash = hmacHash(jwtSecret, code);
    const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60_000);
    const ip = getClientIp(req);
    const conn = getDbFromRequest(req);

    await conn.transaction(async (tx) => {
      await tx.query(
        `
        UPDATE email_otps
        SET consumed_at = now()
        WHERE email = $1 AND consumed_at IS NULL
        `,
        [body.email],
      );
      await tx.query(
        `
        INSERT INTO email_otps (email, code_hash, expires_at, ip)
        VALUES ($1, $2, $3, $4)
        `,
        [body.email, codeHash, expiresAt, ip],
      );
    });

    const sender = req.app.locals.sendOtpEmail || sendOtpEmail;
    await sender({
      toEmail: body.email,
      code,
      appEnv: settings.appEnv || "local",
      emailApiKey: settings.emailApiKey || "",
      emailFrom: settings.emailFrom || "",
      nodemailerUrl: settings.nodemailerUrl || "",
      mailerSecret: settings.mailerSecret || "",
    });

    res.json({ ok: true, id: null });
  }),
);

authRouter.post(
  "/auth/email/verify",
  asyncHandler(async (req, res) => {
    const body = validateOrThrow(EmailOtpVerifyRequestSchema, req.body);
    const settings = req.app.locals.settings || {};
    const jwtSecret = settings.jwtSecret || "";
    if (!jwtSecret) {
      throw new AppError(500, "auth_not_configured", "JWT_SECRET is not set");
    }

    const conn = getDbFromRequest(req);
    const otpRes = await conn.query(
      `
      SELECT id::text AS id, code_hash, expires_at, attempts
      FROM email_otps
      WHERE email = $1
        AND consumed_at IS NULL
        AND expires_at > now()
      ORDER BY created_at DESC
      LIMIT 1
      `,
      [body.email],
    );
    const otpRow = otpRes.rows[0];

    if (!otpRow || Number(otpRow.attempts) >= OTP_MAX_ATTEMPTS) {
      throw new AppError(401, "invalid_otp", "Invalid or expired code");
    }

    const candidateHash = hmacHash(jwtSecret, body.code);
    if (!timingSafeEqualStr(candidateHash, String(otpRow.code_hash))) {
      const newAttempts = Number(otpRow.attempts) + 1;
      await conn.transaction(async (tx) => {
        await tx.query(
          `
          UPDATE email_otps
          SET attempts = $1,
              consumed_at = CASE WHEN $2 >= $3 THEN now() ELSE consumed_at END
          WHERE id = $4::uuid
          `,
          [newAttempts, newAttempts, OTP_MAX_ATTEMPTS, otpRow.id],
        );
      });
      throw new AppError(401, "invalid_otp", "Invalid or expired code");
    }

    const tokens = await conn.transaction(async (tx) => {
      await tx.query("UPDATE email_otps SET consumed_at = now() WHERE id = $1::uuid", [
        otpRow.id,
      ]);
      const user = await upsertUserOnSignin(tx, {
        email: body.email,
        consent: body.consent,
        adminEmails: settings.adminEmailSet || new Set(),
      });
      return issueSessionTokens(tx, { user, jwtSecret });
    });

    res.json(tokens);
  }),
);

authRouter.post(
  "/auth/google",
  asyncHandler(async (req, res) => {
    const body = validateOrThrow(GoogleAuthRequestSchema, req.body);
    const settings = req.app.locals.settings || {};
    const jwtSecret = settings.jwtSecret || "";
    const verifier = req.app.locals.verifyGoogleIdToken || verifyGoogleIdToken;
    const claims = await verifier(body.id_token, settings.googleClientId || "");

    const conn = getDbFromRequest(req);
    const tokens = await conn.transaction(async (tx) => {
      const user = await upsertUserOnSignin(tx, {
        email: String(claims.email),
        googleSub: String(claims.sub),
        consent: body.consent,
        adminEmails: settings.adminEmailSet || new Set(),
      });
      return issueSessionTokens(tx, { user, jwtSecret });
    });

    res.json(tokens);
  }),
);

authRouter.post(
  "/auth/refresh",
  asyncHandler(async (req, res) => {
    const body = validateOrThrow(RefreshTokenRequestSchema, req.body);
    const jwtSecret = req.app.locals.settings?.jwtSecret || "";
    if (!jwtSecret) {
      throw new AppError(401, "unauthorized", "Invalid refresh token");
    }

    const tokenHash = hmacHash(jwtSecret, body.refresh_token);
    const conn = getDbFromRequest(req);
    const rowRes = await conn.query(
      `
      SELECT rt.id::text AS token_id,
             u.id::text AS id,
             u.google_sub,
             u.email,
             u.display_name,
             u.language,
             u.role,
             u.trust_score,
             u.banned,
             u.consent_at
      FROM refresh_tokens rt
      JOIN users u ON u.id = rt.user_id
      WHERE rt.token_hash = $1
        AND rt.revoked_at IS NULL
        AND rt.expires_at > now()
      `,
      [tokenHash],
    );
    const row = rowRes.rows[0];
    if (!row) {
      throw new AppError(401, "unauthorized", "Invalid or expired refresh token");
    }

    const tokens = await conn.transaction(async (tx) => {
      await tx.query("UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1::uuid", [
        row.token_id,
      ]);
      return issueSessionTokens(tx, { user: row, jwtSecret });
    });

    res.json(tokens);
  }),
);

authRouter.post(
  "/auth/logout",
  asyncHandler(async (req, res) => {
    const body = validateOrThrow(RefreshTokenRequestSchema, req.body);
    const jwtSecret = req.app.locals.settings?.jwtSecret || "";
    if (jwtSecret) {
      const tokenHash = hmacHash(jwtSecret, body.refresh_token);
      const conn = getDbFromRequest(req);
      await conn.transaction(async (tx) => {
        await tx.query(
          `
          UPDATE refresh_tokens
          SET revoked_at = now()
          WHERE token_hash = $1 AND revoked_at IS NULL
          `,
          [tokenHash],
        );
      });
    }
    res.json({ ok: true, id: null });
  }),
);
