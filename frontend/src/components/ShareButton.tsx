"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { shareJourney, type Journey } from "@/lib/api";

export function ShareButton({ journey }: { journey: Journey }) {
  const t = useTranslations("journey");
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  async function handleShare() {
    setBusy(true);
    try {
      const res = await shareJourney(journey);
      const base =
        process.env.NEXT_PUBLIC_SITE_URL ||
        (typeof window !== "undefined" ? window.location.origin : "");
      const fullUrl = `${base.replace(/\/+$/, "")}${res.url}`;
      setShareUrl(fullUrl);

      const text = `${t("shareText", { minutes: journey.total_minutes })} ${fullUrl}`;
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({ title: "Gantavya", text, url: fullUrl });
      }
    } catch {
      // fallback link UI remains accessible if share fails or is cancelled
    } finally {
      setBusy(false);
    }
  }

  async function handleCopy() {
    if (!shareUrl || !navigator.clipboard) return;
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  const whatsappHref = shareUrl
    ? `https://wa.me/?text=${encodeURIComponent(
        `${t("shareText", { minutes: journey.total_minutes })} ${shareUrl}`,
      )}`
    : null;

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={handleShare}
        disabled={busy}
        className="tap-target inline-flex w-full items-center justify-center rounded-full border border-border bg-surface px-4 py-2.5 text-sm font-semibold text-ink transition hover:bg-surface-muted disabled:opacity-60"
      >
        {busy ? t("sharing") : t("share")}
      </button>

      {shareUrl ? (
        <div className="flex flex-wrap gap-2 rounded-2xl border border-border bg-surface-muted p-2.5">
          {whatsappHref ? (
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="tap-target inline-flex flex-1 items-center justify-center rounded-full bg-emerald-700 px-3 py-2 text-xs font-semibold text-white"
            >
              {t("shareWhatsapp")}
            </a>
          ) : null}
          <button
            type="button"
            onClick={handleCopy}
            className="tap-target inline-flex flex-1 items-center justify-center rounded-full border border-border bg-surface px-3 py-2 text-xs font-semibold text-ink"
          >
            {copied ? t("copied") : t("copyLink")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
