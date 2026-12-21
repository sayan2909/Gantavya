import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../src/app.js";
import { createSettings } from "../src/core/config.js";
import { clearRateLimits } from "../src/core/ratelimit.js";
import { createAccessToken, hmacHash } from "../src/core/security.js";
import { sendOtpEmail } from "../src/routers/auth.js";
import { computeUserTrustScore } from "../src/services/fares.js";
import { jsonFetch, withServer } from "./helpers.js";

const JWT_SECRET = "test-jwt-secret-key-32-chars-minimum";

class FakeAuthConn {
  constructor() {
    this.users = new Map();
    this.emailOtps = [];
    this.refreshTokens = [];
    this.savedTrips = [];
    this.stops = [];
    this.legs = [
      {
        id: "33333333-3333-3333-3333-333333333333",
        fare_basis: "per_person",
        fare_type: "negotiated",
        official_fare: null,
        seed_fare_low: 10.0,
        seed_fare_high: 20.0,
        current_median: 15.0,
        status: "verified",
        created_by: null,
      },
    ];
    this.fareObservations = [];
    this.tripFeedback = [];
    this.reports = [];
    this.auditLog = [];
  }

  async transaction(fn) {
    return fn(this);
  }

  async query(sql, params = []) {
    const n = sql.replace(/\s+/g, " ").trim();

    if (n.includes("UPDATE email_otps SET consumed_at = now() WHERE email = $1")) {
      const email = String(params[0]);
      for (const row of this.emailOtps) {
        if (row.email === email && row.consumed_at === null) {
          row.consumed_at = new Date();
        }
      }
      return { rows: [] };
    }

    if (n.startsWith("INSERT INTO email_otps")) {
      const otpId = `10000000-0000-0000-0000-${String(this.emailOtps.length + 1).padStart(12, "0")}`;
      this.emailOtps.push({
        id: otpId,
        email: String(params[0]),
        code_hash: String(params[1]),
        expires_at: params[2],
        attempts: 0,
        consumed_at: null,
        ip: params[3],
        created_at: new Date(),
      });
      return { rows: [] };
    }

    if (n.includes("FROM email_otps WHERE email = $1")) {
      const email = String(params[0]);
      const now = Date.now();
      const matches = [...this.emailOtps]
        .reverse()
        .filter(
          (r) =>
            r.email === email &&
            r.consumed_at === null &&
            new Date(r.expires_at).getTime() > now,
        );
      return { rows: matches.slice(0, 1) };
    }

    if (n.startsWith("UPDATE email_otps SET attempts = $1")) {
      const [attempts, , maxAttempts, oid] = params;
      for (const r of this.emailOtps) {
        if (r.id === String(oid)) {
          r.attempts = Number(attempts);
          if (Number(attempts) >= Number(maxAttempts)) {
            r.consumed_at = new Date();
          }
        }
      }
      return { rows: [] };
    }

    if (n.startsWith("UPDATE email_otps SET consumed_at = now() WHERE id =")) {
      for (const r of this.emailOtps) {
        if (r.id === String(params[0])) r.consumed_at = new Date();
      }
      return { rows: [] };
    }

    if (n.includes("FROM users WHERE email = $1")) {
      const email = String(params[0]);
      for (const u of this.users.values()) {
        if (u.email === email) return { rows: [u] };
      }
      return { rows: [] };
    }

    if (n.includes("FROM users WHERE id = $1::uuid")) {
      const u = this.users.get(String(params[0]));
      return { rows: u ? [u] : [] };
    }

    if (n.startsWith("UPDATE users SET google_sub = $1")) {
      const u = this.users.get(String(params[1]));
      if (u) u.google_sub = String(params[0]);
      return { rows: [] };
    }

    if (n.startsWith("UPDATE users SET consent_at = $1")) {
      const u = this.users.get(String(params[1]));
      if (u) u.consent_at = params[0];
      return { rows: [] };
    }

    if (n.startsWith("UPDATE users SET banned = true")) {
      const u = this.users.get(String(params[0]));
      if (u) u.banned = true;
      return { rows: [] };
    }

    if (n.startsWith("UPDATE users SET display_name = $1")) {
      const [disp, lang, uid] = params;
      const u = this.users.get(String(uid));
      if (u) {
        u.display_name = disp;
        u.language = lang;
        return { rows: [u] };
      }
      return { rows: [] };
    }

    if (n.startsWith("INSERT INTO users")) {
      const uid = `20000000-0000-0000-0000-${String(this.users.size + 1).padStart(12, "0")}`;
      const user = {
        id: uid,
        google_sub: params[0],
        email: String(params[1]),
        display_name: null,
        language: "en",
        role: String(params[2]),
        trust_score: 1.0,
        banned: false,
        consent_at: params[3],
      };
      this.users.set(uid, user);
      return { rows: [user] };
    }

    if (n.startsWith("INSERT INTO refresh_tokens")) {
      const tid = `30000000-0000-0000-0000-${String(this.refreshTokens.length + 1).padStart(12, "0")}`;
      this.refreshTokens.push({
        id: tid,
        user_id: String(params[0]),
        token_hash: String(params[1]),
        expires_at: params[2],
        revoked_at: null,
      });
      return { rows: [] };
    }

    if (n.includes("FROM refresh_tokens rt JOIN users u")) {
      const thash = String(params[0]);
      const now = Date.now();
      const rt = this.refreshTokens.find(
        (r) =>
          r.token_hash === thash &&
          r.revoked_at === null &&
          new Date(r.expires_at).getTime() > now,
      );
      if (!rt) return { rows: [] };
      const user = this.users.get(rt.user_id);
      if (!user) return { rows: [] };
      return { rows: [{ ...user, token_id: rt.id }] };
    }

    if (n.startsWith("UPDATE refresh_tokens SET revoked_at = now() WHERE id =")) {
      for (const r of this.refreshTokens) {
        if (r.id === String(params[0])) r.revoked_at = new Date();
      }
      return { rows: [] };
    }

    if (n.startsWith("UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash =")) {
      for (const r of this.refreshTokens) {
        if (r.token_hash === String(params[0])) r.revoked_at = new Date();
      }
      return { rows: [] };
    }

    if (n.startsWith("INSERT INTO saved_trips")) {
      const uid = String(params[0]);
      const shash = String(params[2]);
      let existing = this.savedTrips.find((t) => t.user_id === uid && t.snapshot_hash === shash);
      if (!existing) {
        existing = {
          id: `40000000-0000-0000-0000-${String(this.savedTrips.length + 1).padStart(12, "0")}`,
          user_id: uid,
          journey: { id: "j-1" },
          snapshot_hash: shash,
          created_at: new Date(),
        };
        this.savedTrips.push(existing);
      }
      return { rows: [existing] };
    }

    if (n.startsWith("SELECT") && n.includes("FROM saved_trips")) {
      return { rows: this.savedTrips.filter((t) => t.user_id === String(params[0])) };
    }

    if (n.includes("DELETE FROM saved_trips WHERE user_id = $1::uuid")) {
      this.savedTrips = this.savedTrips.filter((t) => t.user_id !== String(params[0]));
      return { rows: [] };
    }

    if (n.startsWith("UPDATE fare_observations SET user_id = NULL")) {
      for (const obs of this.fareObservations) {
        if (obs.user_id === String(params[0])) obs.user_id = null;
      }
      return { rows: [] };
    }

    if (n.startsWith("UPDATE stops SET created_by = NULL")) {
      for (const st of this.stops) {
        if (st.created_by === String(params[0])) st.created_by = null;
      }
      return { rows: [] };
    }

    if (n.startsWith("UPDATE legs SET created_by = NULL")) {
      for (const lg of this.legs) {
        if (lg.created_by === String(params[0])) lg.created_by = null;
      }
      return { rows: [] };
    }

    if (n.startsWith("DELETE FROM users WHERE id = $1::uuid")) {
      this.users.delete(String(params[0]));
      return { rows: [] };
    }

    if (n.includes("FROM legs l LEFT JOIN leg_fares lf ON lf.leg_id = l.id WHERE l.id = $1")) {
      const lid = String(params[0]);
      const leg = this.legs.find((lg) => lg.id === lid);
      return { rows: leg ? [leg] : [] };
    }

    if (n.includes("FROM fare_observations WHERE leg_id = $1") && n.includes("AND device_id = $2")) {
      return { rows: [] };
    }

    if (n.startsWith("INSERT INTO fare_observations")) {
      this.fareObservations.push({
        id: `50000000-0000-0000-0000-${String(this.fareObservations.length + 1).padStart(12, "0")}`,
        leg_id: String(params[0]),
        amount: Number(params[1]),
        weight: Number(params[7]),
        status: String(params[8]),
        user_id: params[10] ? String(params[10]) : null,
      });
      return { rows: [] };
    }

    if (n.startsWith("INSERT INTO stops")) {
      const sid = `60000000-0000-0000-0000-${String(this.stops.length + 1).padStart(12, "0")}`;
      this.stops.push({
        id: sid,
        name: params[0],
        status: "pending",
        created_by: String(params[params.length - 1]),
      });
      return { rows: [{ id: sid }] };
    }

    if (n.startsWith("INSERT INTO audit_log")) {
      this.auditLog.push({ actor: params[0], action: params[1] });
      return { rows: [] };
    }

    return { rows: [] };
  }
}

function makeAuthApp() {
  clearRateLimits();
  const app = createApp(
    createSettings({
      jwtSecret: JWT_SECRET,
      adminEmails: "boss@gantavya.in",
      googleClientId: "google-client-123",
      appEnv: "local",
    }),
  );
  const conn = new FakeAuthConn();
  app.locals.dbOverride = conn;
  return { app, conn };
}

test("expired and invalid tokens return 401", async () => {
  const { app } = makeAuthApp();
  const expired = createAccessToken({
    userId: "20000000-0000-0000-0000-000000000001",
    role: "user",
    secret: JWT_SECRET,
    now: new Date(Date.now() - 30 * 60_000),
  });

  await withServer(app, async (baseUrl) => {
    const rInvalid = await jsonFetch(`${baseUrl}/api/v1/me`, {
      headers: { Authorization: "Bearer not-a-jwt" },
    });
    const rExpired = await jsonFetch(`${baseUrl}/api/v1/me`, {
      headers: { Authorization: `Bearer ${expired}` },
    });
    assert.equal(rInvalid.status, 401);
    assert.equal(rExpired.status, 401);
  });
});

test("otp flow once, expiry, lockout, and admin email", async () => {
  const { app, conn } = makeAuthApp();
  const capturedCodes = [];
  app.locals.sendOtpEmail = async ({ code }) => {
    capturedCodes.push(String(code));
  };

  await withServer(app, async (baseUrl) => {
    const r1 = await jsonFetch(`${baseUrl}/api/v1/auth/email/request`, {
      method: "POST",
      json: { email: "Boss@Gantavya.in", consent: true },
    });
    assert.equal(r1.status, 200);
    assert.equal(r1.json.ok, true);
    const code1 = capturedCodes.at(-1);

    const v1 = await jsonFetch(`${baseUrl}/api/v1/auth/email/verify`, {
      method: "POST",
      json: { email: "boss@gantavya.in", code: code1, consent: true },
    });
    assert.equal(v1.status, 200);
    assert.equal(v1.json.user.role, "admin");
    assert.ok(v1.json.user.consent_at !== null);

    const reuse = await jsonFetch(`${baseUrl}/api/v1/auth/email/verify`, {
      method: "POST",
      json: { email: "boss@gantavya.in", code: code1 },
    });
    assert.equal(reuse.status, 401);

    await jsonFetch(`${baseUrl}/api/v1/auth/email/request`, {
      method: "POST",
      json: { email: "user@gantavya.in" },
    });
    const code2 = capturedCodes.at(-1);
    const wrongCode = code2 !== "000000" ? "000000" : "999999";
    for (let i = 0; i < 5; i++) {
      const bad = await jsonFetch(`${baseUrl}/api/v1/auth/email/verify`, {
        method: "POST",
        json: { email: "user@gantavya.in", code: wrongCode },
      });
      assert.equal(bad.status, 401);
    }
    const locked = await jsonFetch(`${baseUrl}/api/v1/auth/email/verify`, {
      method: "POST",
      json: { email: "user@gantavya.in", code: code2 },
    });
    assert.equal(locked.status, 401);

    await jsonFetch(`${baseUrl}/api/v1/auth/email/request`, {
      method: "POST",
      json: { email: "exp@gantavya.in" },
    });
    const expCode = capturedCodes.at(-1);
    conn.emailOtps.at(-1).expires_at = new Date(Date.now() - 60_000);
    const expResp = await jsonFetch(`${baseUrl}/api/v1/auth/email/verify`, {
      method: "POST",
      json: { email: "exp@gantavya.in", code: expCode },
    });
    assert.equal(expResp.status, 401);
  });
});

test("google, refresh, logout, roles, ban, and delete /me", async () => {
  const { app, conn } = makeAuthApp();
  app.locals.verifyGoogleIdToken = async () => ({
    email: "commuter@example.com",
    sub: "google-sub-1",
  });

  await withServer(app, async (baseUrl) => {
    const gResp = await jsonFetch(`${baseUrl}/api/v1/auth/google`, {
      method: "POST",
      json: { id_token: "valid-google-token", consent: true },
    });
    assert.equal(gResp.status, 200);
    const access = gResp.json.access_token;
    const refresh = gResp.json.refresh_token;
    const uid = gResp.json.user.id;

    const adminDenied = await jsonFetch(`${baseUrl}/api/v1/admin/queue`, {
      headers: { Authorization: `Bearer ${access}` },
    });
    assert.equal(adminDenied.status, 403);

    const fareResp = await jsonFetch(`${baseUrl}/api/v1/fares`, {
      method: "POST",
      headers: { Authorization: `Bearer ${access}`, "X-Device-Id": "dev-auth" },
      json: {
        leg_id: "33333333-3333-3333-3333-333333333333",
        amount: 16,
        fare_basis: "per_person",
      },
    });
    assert.equal(fareResp.status, 200);
    assert.equal(conn.fareObservations[0].user_id, uid);
    assert.ok(Math.abs(conn.fareObservations[0].weight - 0.6) < 1e-6);

    const saved = await jsonFetch(`${baseUrl}/api/v1/me/trips`, {
      method: "POST",
      headers: { Authorization: `Bearer ${access}` },
      json: { journey: { id: "j-1" }, snapshot_hash: "hash-abc-123" },
    });
    assert.equal(saved.status, 200);
    assert.equal(conn.savedTrips.length, 1);

    const stopSug = await jsonFetch(`${baseUrl}/api/v1/stops`, {
      method: "POST",
      headers: { Authorization: `Bearer ${access}` },
      json: { name: "College Street", type: "crossing", lat: 22.575, lng: 88.363 },
    });
    assert.equal(stopSug.status, 200);
    assert.equal(conn.stops[0].status, "pending");

    const ref = await jsonFetch(`${baseUrl}/api/v1/auth/refresh`, {
      method: "POST",
      json: { refresh_token: refresh },
    });
    assert.equal(ref.status, 200);
    const newRefresh = ref.json.refresh_token;
    assert.notEqual(newRefresh, refresh);

    const oldReuse = await jsonFetch(`${baseUrl}/api/v1/auth/refresh`, {
      method: "POST",
      json: { refresh_token: refresh },
    });
    assert.equal(oldReuse.status, 401);

    const out = await jsonFetch(`${baseUrl}/api/v1/auth/logout`, {
      method: "POST",
      json: { refresh_token: newRefresh },
    });
    assert.equal(out.status, 200);

    const afterLogout = await jsonFetch(`${baseUrl}/api/v1/auth/refresh`, {
      method: "POST",
      json: { refresh_token: newRefresh },
    });
    assert.equal(afterLogout.status, 401);

    const delResp = await jsonFetch(`${baseUrl}/api/v1/me`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${access}` },
    });
    assert.equal(delResp.status, 200);
    assert.deepEqual(conn.savedTrips, []);
    assert.equal(conn.fareObservations[0].user_id, null);
    assert.equal(conn.stops[0].created_by, null);

    const bannedId = "20000000-0000-0000-0000-000000000099";
    conn.users.set(bannedId, {
      id: bannedId,
      email: "banned@example.com",
      role: "user",
      trust_score: 1.0,
      banned: true,
      language: "en",
    });
    const bannedToken = createAccessToken({
      userId: bannedId,
      role: "user",
      secret: JWT_SECRET,
    });
    const bannedWrite = await jsonFetch(`${baseUrl}/api/v1/fares`, {
      method: "POST",
      headers: { Authorization: `Bearer ${bannedToken}`, "X-Device-Id": "dev-b" },
      json: {
        leg_id: "33333333-3333-3333-3333-333333333333",
        amount: 16,
        fare_basis: "per_person",
      },
    });
    assert.equal(bannedWrite.status, 403);
    assert.notEqual(hmacHash(JWT_SECRET, "check"), "");
  });
});

test("trust score rises, falls, and held never lowers", () => {
  const now = new Date();
  const legMedians = new Map([["leg-1", 20.0]]);
  const observations = [
    {
      id: "o1",
      leg_id: "leg-1",
      amount: 21.0,
      fare_basis: "per_person",
      traveled_at: now,
      source: "community",
      status: "accepted",
    },
    {
      id: "o2",
      leg_id: "leg-1",
      amount: 35.0,
      fare_basis: "per_person",
      traveled_at: now,
      source: "community",
      status: "accepted",
    },
    {
      id: "o3",
      leg_id: "leg-1",
      amount: 99.0,
      fare_basis: "per_person",
      traveled_at: now,
      source: "community",
      status: "held",
    },
    {
      id: "o4",
      leg_id: "leg-1",
      amount: 500.0,
      fare_basis: "per_person",
      traveled_at: now,
      source: "community",
      status: "rejected",
    },
  ];
  const score = computeUserTrustScore(observations, legMedians, new Set(["o2"]));
  assert.equal(score, 0.9);

  const manyGood = Array.from({ length: 30 }, (_, i) => ({
    id: `g${i}`,
    leg_id: "leg-1",
    amount: 20.0,
    fare_basis: "per_person",
    traveled_at: now,
    source: "community",
    status: "accepted",
  }));
  assert.equal(computeUserTrustScore(manyGood, legMedians, new Set()), 2.0);
});

test("sendOtpEmail uses nodemailer when configured", async () => {
  const sentRequests = [];
  const fakeFetch = async (url, init) => {
    sentRequests.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  await sendOtpEmail({
    toEmail: "commuter@example.com",
    code: "123456",
    appEnv: "local",
    emailApiKey: "",
    emailFrom: "",
    nodemailerUrl: "http://127.0.0.1:3000/api/internal/send-otp",
    mailerSecret: "secret-123",
    fetchFn: fakeFetch,
  });

  assert.equal(sentRequests.length, 1);
  assert.equal(sentRequests[0].url, "http://127.0.0.1:3000/api/internal/send-otp");
  assert.equal(sentRequests[0].headers["X-Mailer-Secret"], "secret-123");
  assert.equal(sentRequests[0].body.to, "commuter@example.com");
  assert.equal(sentRequests[0].body.code, "123456");
});
