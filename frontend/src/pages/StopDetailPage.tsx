import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import { ConfidenceBadge } from "@/components/ConfidenceBadge";
import { DetailPageSkeleton } from "@/components/LoadingUI";
import { useLocale, useTranslations } from "@/i18n/I18nProvider";
import { getStopDetail } from "@/lib/api";
import { formatFareRange, formatRupees, pickStopName } from "@/lib/format";

export function StopDetailPage() {
  const { id = "" } = useParams<{ id: string }>();
  const locale = useLocale();
  const t = useTranslations("stopPage");
  const tCommon = useTranslations("common");
  const tModes = useTranslations("modes");

  const query = useQuery({
    queryKey: ["stop-detail", id, locale],
    enabled: Boolean(id),
    queryFn: () => getStopDetail(id, locale),
  });

  const stop = query.data;

  useEffect(() => {
    document.title = stop ? `${pickStopName(stop, locale)} · Gantavya` : "Stop Guide · Gantavya";
  }, [stop, locale]);

  if (query.isPending) {
    return (
      <main className="mx-auto w-full px-4 py-7 sm:px-6 lg:px-10 xl:px-14">
        <DetailPageSkeleton />
      </main>
    );
  }

  if (query.isError || !stop) {
    return (
      <main className="mx-auto w-full px-4 py-7 sm:px-6 lg:px-10 xl:px-14">
        <div className="rounded-3xl border border-border bg-surface p-8 text-center shadow-sm">
          <p className="text-sm text-ink-muted">Stop not found.</p>
          <Link
            to="/hubs"
            className="tap-target mt-4 inline-flex items-center rounded-full bg-brand px-5 py-2.5 text-sm font-semibold text-brand-ink"
          >
            {t("searchFromHere")}
          </Link>
        </div>
      </main>
    );
  }

  const verifiedDate = stop.last_verified_at
    ? new Date(stop.last_verified_at).toLocaleDateString(locale === "bn" ? "bn-IN" : "en-IN")
    : null;

  return (
    <main className="mx-auto w-full space-y-6 px-4 py-7 sm:px-6 lg:px-10 xl:px-14">
      <header className="page-enter relative overflow-hidden rounded-[28px] border border-white/80 bg-[#f6f3ee] p-6 shadow-[0_20px_54px_-24px_rgba(24,24,27,0.2)] sm:p-10">
        <img
          src={stop.photo_urls[0] || "/images/kolkata-ferry-warm.jpg"}
          alt=""
          width={1600}
          height={900}
          className="hero-ambient-zoom absolute inset-0 h-full w-full object-cover object-center"
        />
        <div aria-hidden="true" className="editorial-hero-scrim absolute inset-0" />
        <div className="relative z-10 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-4xl">
                {pickStopName(stop, locale)}
              </h1>
              {stop.name_bn && locale === "en" ? (
                <p className="mt-0.5 text-sm font-medium text-[#8a6536]">{stop.name_bn}</p>
              ) : null}
            </div>
            <span className="rounded-full border border-stone-200/80 bg-white/85 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-zinc-700 backdrop-blur-sm">
              {stop.type.replace(/_/g, " ")}
            </span>
          </div>

          {stop.landmark_hint ? (
            <p className="max-w-2xl text-sm leading-relaxed text-zinc-700">{stop.landmark_hint}</p>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {verifiedDate ? (
              <p className="text-xs font-medium text-zinc-600">{t("lastVerified", { date: verifiedDate })}</p>
            ) : null}
            <Link
              to={`/search?oStop=${encodeURIComponent(stop.id)}&oName=${encodeURIComponent(
                pickStopName(stop, locale),
              )}&oLat=${stop.lat}&oLng=${stop.lng}`}
              className="tap-target inline-flex items-center gap-2 rounded-full bg-zinc-900 px-5 py-2.5 text-xs font-bold text-white shadow-md transition hover:bg-zinc-800"
            >
              <span>{t("searchFromHere")}</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </header>

      {stop.photo_urls.length > 0 ? (
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {stop.photo_urls.map((url, idx) => (
            <div key={url} className="overflow-hidden rounded-2xl border border-border bg-surface">
              <img
                src={url}
                alt={`${stop.name} ${idx + 1}`}
                width={640}
                height={360}
                loading="lazy"
                className="h-48 w-full object-cover"
              />
            </div>
          ))}
        </section>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-ink">{t("outgoingLegs")}</h2>
        {stop.outgoing_legs.length === 0 ? (
          <p className="rounded-3xl border border-border bg-surface p-5 text-sm text-ink-muted shadow-sm">
            {t("noOutgoing")}
          </p>
        ) : (
          <ul className="space-y-3">
            {stop.outgoing_legs.map((leg) => {
              const range = leg.fare ? formatFareRange(leg.fare.low, leg.fare.high) : null;
              return (
                <li
                  key={leg.id}
                  className="space-y-2.5 rounded-3xl border border-border bg-surface p-5 shadow-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded-full border border-border bg-surface-muted/70 px-3 py-1 text-xs font-bold text-ink">
                        {tModes.has(leg.mode) ? tModes(leg.mode) : leg.mode}
                      </span>
                      <Link
                        to={`/stop/${encodeURIComponent(leg.to_stop.id ?? "")}`}
                        className="font-bold text-highlight hover:underline"
                      >
                        → {pickStopName(leg.to_stop, locale)}
                      </Link>
                    </div>
                    <span className="text-xs font-semibold text-ink-muted">
                      {tCommon("minutes", { count: leg.typical_minutes })}
                    </span>
                  </div>

                  {leg.fare ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-bold text-ink">
                        {leg.fare.median !== null
                          ? tCommon("approx", { amount: formatRupees(leg.fare.median) })
                          : null}{" "}
                        {range ? (
                          <span className="font-normal text-ink-muted">
                            ({tCommon("range", { low: range.low, high: range.high })})
                          </span>
                        ) : null}
                      </p>
                      <ConfidenceBadge
                        confidence={leg.fare.confidence}
                        nReports={leg.fare.n_reports}
                        showReportCount={leg.fare.confidence !== "official"}
                      />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-ink">{t("recentFares")}</h2>
        {stop.recent_fares.length === 0 ? (
          <p className="rounded-3xl border border-border bg-surface p-5 text-sm text-ink-muted shadow-sm">
            {t("noRecentFares")}
          </p>
        ) : (
          <ul className="space-y-2.5">
            {stop.recent_fares.map((obs) => (
              <li
                key={obs.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-surface px-4 py-3 text-sm shadow-sm"
              >
                <span className="font-semibold text-ink">
                  {formatRupees(obs.amount)} ·{" "}
                  {obs.fare_basis === "per_vehicle"
                    ? tCommon("perVehicle")
                    : tCommon("perPerson")}
                </span>
                <span className="text-xs text-ink-muted">
                  {obs.time_band ? `${obs.time_band} · ` : ""}
                  {new Date(obs.traveled_at).toLocaleDateString(
                    locale === "bn" ? "bn-IN" : "en-IN",
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
