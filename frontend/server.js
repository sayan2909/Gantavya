import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import express from "express";
import nodemailer from "nodemailer";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load .env first, then let .env.local override (matching standard React/Vite behavior)
dotenv.config({ path: path.join(__dirname, ".env"), quiet: true });
dotenv.config({ path: path.join(__dirname, ".env.local"), override: true, quiet: true });

const SendOtpBodySchema = z.object({
  to: z.string().email().max(254),
  code: z.string().regex(/^\d{6}$/),
  expires_minutes: z.number().int().min(1).max(60).default(10),
});

function timingSafeMatch(provided, expected) {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function getSiteUrl() {
  return (
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.VITE_SITE_URL ||
    "http://localhost:5173"
  ).replace(/\/+$/, "");
}

function getApiBaseUrl() {
  const base =
    process.env.NEXT_PUBLIC_API_URL ||
    process.env.VITE_API_URL ||
    "http://localhost:8000";
  return `${base.replace(/\/+$/, "")}/api/v1`;
}

async function safeFetchJson(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function startServer() {
  const isDev = process.argv.includes("--dev") || process.env.NODE_ENV !== "production";
  const port = Number(process.env.PORT || 5173);
  const app = express();

  app.use(express.json());

  app.post("/api/internal/send-otp", async (req, res) => {
    const configuredSecret = process.env.MAILER_SECRET || "";
    const headerSecret = req.get("x-mailer-secret") || "";

    if (!configuredSecret) {
      res.status(503).json({ ok: false, error: "mailer_secret_not_configured" });
      return;
    }
    if (!timingSafeMatch(headerSecret, configuredSecret)) {
      res.status(401).json({ ok: false, error: "unauthorized" });
      return;
    }

    const parsed = SendOtpBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: "validation_error" });
      return;
    }

    const smtpUser = (process.env.SMTP_USER || "").trim();
    const smtpPass = (process.env.SMTP_PASS || "").trim();
    if (!smtpUser || !smtpPass) {
      res.status(503).json({ ok: false, error: "smtp_not_configured" });
      return;
    }

    const smtpHost = (process.env.SMTP_HOST || "").trim();
    const smtpPort = Number(process.env.SMTP_PORT || "465");
    const smtpSecure =
      process.env.SMTP_SECURE !== undefined
        ? process.env.SMTP_SECURE === "true"
        : smtpPort === 465;
    const fromAddress = (process.env.SMTP_FROM || smtpUser).trim();

    const transporter = smtpHost
      ? nodemailer.createTransport({
          host: smtpHost,
          port: Number.isFinite(smtpPort) ? smtpPort : 465,
          secure: smtpSecure,
          auth: { user: smtpUser, pass: smtpPass },
        })
      : nodemailer.createTransport({
          service: "gmail",
          auth: { user: smtpUser, pass: smtpPass },
        });

    const { to, code, expires_minutes: expiresMinutes } = parsed.data;
    const subject = "Your Gantavya sign-in code";
    const text = [
      `Your 6-digit Gantavya sign-in code is: ${code}`,
      `It expires in ${expiresMinutes} minutes.`,
      "If you did not request this code, you can safely ignore this email.",
    ].join("\n\n");
    const html = `
      <div style="font-family:system-ui,-apple-system,sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:16px;color:#0f172a">
        <h2 style="margin:0 0 8px;font-size:20px;color:#0f294a">Sign in to Gantavya</h2>
        <p style="margin:0 0 18px;font-size:14px;color:#475569">Use this 6-digit code to finish signing in. It expires in ${expiresMinutes} minutes.</p>
        <div style="padding:14px 18px;background:#f4f7fb;border:1px solid #e2e8f0;border-radius:12px;text-align:center;font-size:28px;font-weight:800;letter-spacing:0.3em;color:#0f294a">${code}</div>
        <p style="margin:18px 0 0;font-size:12px;color:#64748b">If you did not request this code, you can ignore this email.</p>
      </div>
    `.trim();

    try {
      await transporter.sendMail({
        from: fromAddress,
        to,
        subject,
        text,
        html,
      });
      res.json({ ok: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to send OTP email";
      res.status(502).json({ ok: false, error: "smtp_send_failed", message });
    }
  });

  app.get("/robots.txt", (_req, res) => {
    const baseUrl = getSiteUrl();
    res.type("text/plain").send(
      [
        "User-agent: *",
        "Allow: /",
        "Disallow: /admin",
        "Disallow: /dev",
        "Disallow: /api",
        `Sitemap: ${baseUrl}/sitemap.xml`,
      ].join("\n"),
    );
  });

  app.get("/sitemap.xml", async (_req, res) => {
    const baseUrl = getSiteUrl();
    const apiBase = getApiBaseUrl();
    const lastMod = new Date().toISOString();

    const urls = [
      { loc: `${baseUrl}/`, changefreq: "daily", priority: "1.0" },
      { loc: `${baseUrl}/hubs`, changefreq: "daily", priority: "0.8" },
      { loc: `${baseUrl}/contribute`, changefreq: "weekly", priority: "0.6" },
      { loc: `${baseUrl}/about`, changefreq: "monthly", priority: "0.4" },
      { loc: `${baseUrl}/help`, changefreq: "monthly", priority: "0.4" },
    ];

    const [routesRes, hubsRes, nearStopsRes] = await Promise.all([
      safeFetchJson(`${apiBase}/route-pages`),
      safeFetchJson(`${apiBase}/hubs?lang=en`),
      safeFetchJson(`${apiBase}/stops?near=22.5726,88.3639&radius=50000`),
    ]);

    const stopIds = new Set();
    for (const hub of hubsRes?.hubs || []) stopIds.add(hub.id);
    for (const stop of nearStopsRes?.stops || []) stopIds.add(stop.id);
    for (const id of stopIds) {
      urls.push({
        loc: `${baseUrl}/stop/${encodeURIComponent(id)}`,
        changefreq: "daily",
        priority: "0.7",
      });
    }
    for (const rp of routesRes?.route_pages || []) {
      urls.push({
        loc: `${baseUrl}/route/${encodeURIComponent(rp.slug)}`,
        changefreq: "hourly",
        priority: "0.8",
      });
    }

    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...urls.map(
        (u) =>
          `  <url><loc>${u.loc}</loc><lastmod>${lastMod}</lastmod><changefreq>${u.changefreq}</changefreq><priority>${u.priority}</priority></url>`,
      ),
      "</urlset>",
    ].join("\n");
    res.type("application/xml").send(xml);
  });

  if (isDev) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(port, () => {
    console.log(`Gantavya React + Node web server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error(err);
  process.exit(1);
});
