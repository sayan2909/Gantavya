import { useState } from "react";
import { useTranslations } from "@/i18n/I18nProvider";
import { shareJourney, type Journey } from "@/lib/api";
import { env } from "@/lib/env";

interface ShareButtonProps {
  journey: Journey;
  hideTray?: boolean;
  onShareUrl?: (url: string) => void;
}

export function ShareButton({ journey, hideTray = false, onShareUrl }: ShareButtonProps) {
  const t = useTranslations("journey");
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  async function handleShare() {
    setBusy(true);
    try {
      const res = await shareJourney(journey);
      const base =
        env.siteUrl || (typeof window !== "undefined" ? window.location.origin : "");
      const fullUrl = `${base.replace(/\/+$/, "")}${res.url}`;
      setShareUrl(fullUrl);
      onShareUrl?.(fullUrl);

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
    <div className={hideTray ? "w-full" : "space-y-2"}>
      <button
        type="button"
        onClick={handleShare}
        disabled={busy}
        className="tap-target inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full border border-stone-200 bg-[#f6f3ee] px-3.5 py-2 text-xs font-bold text-zinc-900 transition hover:border-zinc-900 hover:bg-white disabled:opacity-60"
      >
        <svg
          aria-hidden="true"
          className="h-3.5 w-3.5 shrink-0"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="18" cy="5" r="3" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="19" r="3" />
          <path d="M8.59 13.51l6.83 3.98M15.41 6.51l-6.82 3.98" />
        </svg>
        <span className="truncate">{busy ? t("sharing") : t("share")}</span>
      </button>

      {!hideTray && shareUrl ? (
        <div className="flex flex-wrap gap-2 rounded-2xl border border-stone-200/80 bg-[#f6f3ee] p-2.5">
          {whatsappHref ? (
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="tap-target inline-flex flex-1 items-center justify-center rounded-full bg-emerald-700 px-3 py-2 text-xs font-bold text-white"
            >
              {t("shareWhatsapp")}
            </a>
          ) : null}
          <button
            type="button"
            onClick={handleCopy}
            className="tap-target inline-flex flex-1 items-center justify-center rounded-full border border-stone-300 bg-white px-3 py-2 text-xs font-bold text-zinc-900"
          >
            {copied ? t("copied") : t("copyLink")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
