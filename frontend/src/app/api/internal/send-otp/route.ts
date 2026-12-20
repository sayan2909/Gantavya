import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { z } from "zod";

export const runtime = "nodejs";

const SendOtpBodySchema = z.object({
  to: z.string().email().max(254),
  code: z.string().regex(/^\d{6}$/),
  expires_minutes: z.number().int().min(1).max(60).default(10),
});

function timingSafeMatch(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  const configuredSecret = process.env.MAILER_SECRET || "";
  const headerSecret = req.headers.get("x-mailer-secret") || "";

  if (!configuredSecret) {
    return NextResponse.json(
      { ok: false, error: "mailer_secret_not_configured" },
      { status: 503 },
    );
  }
  if (!timingSafeMatch(headerSecret, configuredSecret)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  let bodyJson: unknown;
  try {
    bodyJson = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_json" }, { status: 400 });
  }

  const parsed = SendOtpBodySchema.safeParse(bodyJson);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "validation_error" }, { status: 400 });
  }

  const smtpUser = (process.env.SMTP_USER || "").trim();
  const smtpPass = (process.env.SMTP_PASS || "").trim();
  if (!smtpUser || !smtpPass) {
    return NextResponse.json(
      { ok: false, error: "smtp_not_configured" },
      { status: 503 },
    );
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
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to send OTP email";
    return NextResponse.json(
      { ok: false, error: "smtp_send_failed", message },
      { status: 502 },
    );
  }
}
